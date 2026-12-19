import {ScoreError,roster,createAssigned,authorized,command,ownerMatches,view} from './service.mjs';
import {matchHistory} from './history.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
async function body(request){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))throw new ScoreError(415,'JSON required.');
 let size=0;const chunks=[];if(!request.body)throw new ScoreError(400,'Missing body.');
 const reader=request.body.getReader();for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new ScoreError(413,'Request too large.');}chunks.push(value);}
 const all=new Uint8Array(size);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}
 try{const value=JSON.parse(new TextDecoder().decode(all));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw new ScoreError(400,'Invalid JSON.');}
}
export async function route({request,env,data},owner=false){
 try{
  if(env.SINGLES_ENABLED!=='1'||!env.SINGLES_DB)throw new ScoreError(503,'Singles scoring is temporarily unavailable.');
  const url=new URL(request.url);
  if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed.'},405);
  if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)throw new ScoreError(403,'Use the league scoring page.');
  if(owner){
   if(!data?.editor)throw new ScoreError(401,'Owner sign-in required.');
   if(request.method==='GET'&&url.searchParams.get('view')==='history')return json(await matchHistory(env.SINGLES_DB,url.searchParams));
   if(request.method==='GET'){if(!env.TOP_SHOOTERS_DB)throw new ScoreError(503,'Registration source unavailable.');return json({...await roster(env.TOP_SHOOTERS_DB),matches:await ownerMatches(env.SINGLES_DB)});}
   if(request.headers.get('X-MDB-Editor')!=='1')throw new ScoreError(403,'Owner request header required.');
   const input=await body(request);
   if(input.action==='create')return json(await createAssigned(env.SINGLES_DB,env.TOP_SHOOTERS_DB,input,data.editor),201);
   if(input.action==='reopen')return json(await command(env.SINGLES_DB,input.matchId,{id:input.id,version:input.version,action:{type:'reopen',reason:input.reason}},'owner'));
   throw new ScoreError(400,'Unknown owner action.');
  }
  const id=url.searchParams.get('match'),token=request.headers.get('Authorization')?.replace(/^Bearer /,'');
  const current=await authorized(env.SINGLES_DB,id,token);
  if(request.method==='GET')return json({state:view(current.state),seat:current.seat,transport:'poll'});
  const bucket=Math.floor(Date.now()/60000),key=`${bucket}:${id}:${current.seat}`;
  const rate=await env.SINGLES_DB.prepare('INSERT INTO score_rates(key,count) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key).first();
  if(rate.count>120)throw new ScoreError(429,'Too many score changes. Wait a minute, then retry.');
  await env.SINGLES_DB.prepare("DELETE FROM score_rates WHERE CAST(substr(key,1,instr(key,':')-1) AS INTEGER) < ?").bind(bucket-1).run();
  return json(await command(env.SINGLES_DB,id,await body(request),current.seat));
 }catch(e){return json({error:e instanceof ScoreError?e.message:'Scoring is temporarily unavailable. Retry safely.',...(e.state?{state:e.state}:{})},e.status||503);}
}
