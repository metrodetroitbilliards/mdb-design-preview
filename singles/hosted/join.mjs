import {ScoreError,digest} from './service.mjs';
export const CODE_TTL_MS=15*60*1000;
const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 unambiguous symbols, 60 bits.
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const fail=(status,message)=>{throw new ScoreError(status,message);};
export function normalizeCode(value){
 if(typeof value!=='string'||value.length>32)return '';
 const code=value.toUpperCase().replace(/[\s-]/g,'');
 return code.length===12&&[...code].every(c=>alphabet.includes(c))?code:'';
}
function randomCode(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>alphabet[b&31]).join('');}
const unavailable=()=>fail(403,'Code unavailable. Check the code or ask the sender for an invitation.');

// Only the original private invitation for this seat may issue a code. A claimed
// credential grants scoring access, not the ability to issue additional claims.
export async function issueCode(db,input,token,now=Date.now()){
 if(!input||!uuid(input.matchId)||![0,1].includes(input.seat)||!uuid(token))fail(403,'Use this player’s private invitation to create a code.');
 const hash=await digest(token);
 const row=await db.prepare('SELECT seat0,seat1,state FROM score_matches WHERE id=?').bind(input.matchId).first();
 if(!row||[row.seat0,row.seat1][input.seat]!==hash)fail(403,'Use this player’s private invitation to create a code.');
 const state=JSON.parse(row.state);
 if(state.status==='final')fail(409,'This match is finalized.');
 const code=randomCode(),expiresAt=now+CODE_TTL_MS;
 // One SQL statement serializes renewal vs claim. Once claimed, this seat cannot
 // be reissued. A renewal invalidates only the prior unclaimed code.
 const saved=await db.prepare(`INSERT INTO score_join_codes(match_id,seat,code_hash,expires_at)
 SELECT id,?,?,? FROM score_matches WHERE id=? AND json_extract(state,'$.status')!='final'
 ON CONFLICT(match_id,seat) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at
 WHERE score_join_codes.claimed_hash IS NULL
 RETURNING match_id`).bind(input.seat,await digest(code),expiresAt,input.matchId).first();
 if(!saved)fail(409,'This seat is already claimed or the match is finalized. Use the existing private invitation.');
 return {code:code.match(/.{4}/g).join('-'),expiresAt,seat:input.seat,name:state.names[input.seat]};
}

export async function claimCode(db,input,now=Date.now()){
 const code=normalizeCode(input?.code);
 if(!code||!uuid(input?.token))unavailable();
 const codeHash=await digest(code),tokenHash=await digest(input.token);
 // Only the first claimant wins. The match's scoring version/state is untouched.
 let claimed;
 try{claimed=await db.prepare(`UPDATE score_join_codes SET claimed_hash=?,claimed_at=?
 WHERE code_hash=? AND claimed_hash IS NULL AND expires_at>?
 AND EXISTS(SELECT 1 FROM score_matches WHERE id=score_join_codes.match_id AND json_extract(state,'$.status')!='final' AND seat0!=? AND seat1!=?)
 RETURNING match_id,seat`).bind(tokenHash,now,codeHash,now,tokenHash,tokenHash).first();
 }catch(e){if(/UNIQUE constraint failed/.test(e.message))unavailable();throw e;}
 if(claimed)return {matchId:claimed.match_id,seat:claimed.seat};
 // Safe recovery after a lost response, including after expiry/finalization:
 // only the exact high-entropy credential chosen before the initial request works.
 const prior=await db.prepare('SELECT match_id,seat,claimed_hash FROM score_join_codes WHERE code_hash=?').bind(codeHash).first();
 if(prior?.claimed_hash===tokenHash)return {matchId:prior.match_id,seat:prior.seat,replayed:true};
 unavailable();
}
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
async function readBody(request){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'JSON required.');
 const reader=request.body?.getReader();if(!reader)fail(400,'Request required.');
 let size=0,text='';const decoder=new TextDecoder();
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();fail(413,'Request too large.');}text+=decoder.decode(value,{stream:true});}
 try{const input=JSON.parse(text+decoder.decode());if(!input||typeof input!=='object'||Array.isArray(input))throw Error();return input;}catch{fail(400,'Invalid request.');}
}
async function limit(db,key,max){
 const rate=await db.prepare('INSERT INTO score_rates(key,count) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key).first();
 if(rate.count>max)fail(429,'Too many code requests. Wait a minute, then retry.');
}
export async function joinRoute({request,env}){
 try{
  if(env.SINGLES_ENABLED!=='1'||!env.SINGLES_DB)fail(503,'Match joining is unavailable.');
  if(request.method!=='POST')fail(405,'POST required.');
  if(request.headers.get('Origin')!==new URL(request.url).origin)fail(403,'Use the league join page.');
  const db=env.SINGLES_DB,bucket=Math.floor(Date.now()/60000);
  // The edge supplies CF-Connecting-IP; never trust a client-supplied forwarding chain.
  const ip=request.headers.get('CF-Connecting-IP')||'local';
  await limit(db,bucket+':join-ip:'+await digest(ip),20);
  await limit(db,bucket+':join-total',300);
  await db.prepare("DELETE FROM score_rates WHERE CAST(substr(key,1,instr(key,':')-1) AS INTEGER) < ?").bind(bucket-1).run();
  const input=await readBody(request);
  let result;
  if(input.action==='issue')result=await issueCode(db,input,request.headers.get('Authorization')?.replace(/^Bearer /,''));
  else if(input.action==='claim')result=await claimCode(db,input);
  else fail(400,'Unknown request.');
  return Response.json(result,{headers});
 }catch(e){
  const status=e instanceof ScoreError?e.status:503;
  return Response.json({error:e instanceof ScoreError?e.message:'Match joining is temporarily unavailable. Retry safely.'},{status,headers:{...headers,...(status===429?{'Retry-After':'60'}:{})}});
 }
}

