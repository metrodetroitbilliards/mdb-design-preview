import {validatePurpose} from './purpose.mjs';
import {createMatch} from '../engine.mjs';
import {loadMasterRoster} from '../roster.mjs';
import {ScoreError,digest,view} from './service.mjs';
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const fail=(code,message)=>{throw new ScoreError(code,message);};
export async function quoteMatch(input,loader=loadMasterRoster){
 if(![8,9,10].includes(input.format)||!Array.isArray(input.players)||input.players.length!==2||input.players[0]===input.players[1]||!input.players.every(id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)))fail(400,'Select the game and two different roster players.');
 if(![0,1].includes(input.firstBreaker))fail(400,'Choose which player breaks first.');
 let purpose;try{purpose=validatePurpose(input.purpose,input.format);}catch(e){fail(400,e.message);}
 const roster=await loader(),players=input.players.map(id=>roster.players.find(p=>p.id===id));if(players.some(p=>!p))fail(409,'A selected player is no longer available. Search the roster again.');
 const match=createMatch({format:input.format,names:players.map(p=>p.name),ratings:players.map(p=>p.rating),firstBreaker:input.firstBreaker});
 const fingerprint=await digest(JSON.stringify({purpose,format:input.format,players:players.map(p=>({id:p.id,name:p.name,rating:p.rating})),targets:match.targets,firstBreaker:input.firstBreaker}));
 return{purpose,players,firstBreaker:input.firstBreaker,format:match.format,ratings:match.ratings,targets:match.targets,fingerprint,source:'MasterRoster',updatedAt:roster.updatedAt};
}
export async function createSelfMatch(db,input,loader=loadMasterRoster){
 if(!uuid(input.id)||!Array.isArray(input.tokens)||input.tokens.length!==2||!input.tokens.every(uuid)||input.tokens[0]===input.tokens[1]||typeof input.fingerprint!=='string')fail(400,'Invalid match request.');
 const tokenHashes=await Promise.all(input.tokens.map(digest));
 const hash=await digest(JSON.stringify({id:input.id,format:input.format,players:input.players,fingerprint:input.fingerprint,tokenHashes,...(input.firstBreaker!==undefined?{firstBreaker:input.firstBreaker}:{}),...(input.purpose!==undefined?{purpose:input.purpose}:{})}));
 const existing=await db.prepare('SELECT create_hash,state FROM score_matches WHERE id=?').bind(input.id).first();
 if(existing){if(existing.create_hash!==hash)fail(409,'This match request changed.');return{id:input.id,state:view(JSON.parse(existing.state)),replayed:true};}
 const quote=await quoteMatch(input,loader);if(quote.fingerprint!==input.fingerprint)fail(409,'Roster ratings changed. Review the current race before starting.');
 const state=createMatch({format:quote.format,names:quote.players.map(p=>p.name),ratings:quote.ratings,firstBreaker:quote.firstBreaker});
 state.assignment={purpose:quote.purpose,mode:'player-started',eventId:'self-started',eventLabel:'Player-started singles',label:'Player-started '+input.id,playerIds:input.players,sourceTab:'MasterRoster',rosterReadAt:quote.updatedAt,assignedAt:new Date().toISOString()};
 try{await db.prepare('INSERT INTO score_matches(id,event_id,match_label,seat0,seat1,create_hash,state,created) VALUES(?,?,?,?,?,?,?,?)').bind(input.id,'self-started','Player-started '+input.id,...tokenHashes,hash,JSON.stringify(state),new Date().toISOString()).run();}
 catch(e){const retry=await db.prepare('SELECT create_hash,state FROM score_matches WHERE id=?').bind(input.id).first();if(retry?.create_hash===hash)return{id:input.id,state:view(JSON.parse(retry.state)),replayed:true};throw e;}
 return{id:input.id,state:view(state)};
}
export async function selfStartRoute({request,env},loader=()=>loadMasterRoster(env)){
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
 try{if(env.SINGLES_ENABLED!=='1'||!env.SINGLES_DB)fail(503,'Singles is unavailable.');if(request.method!=='POST')fail(405,'POST required.');if(request.headers.get('Origin')!==new URL(request.url).origin)fail(403,'Use the league match page.');if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'JSON required.');
 const reader=request.body?.getReader();if(!reader)fail(400,'Request required.');let size=0,text='';const decoder=new TextDecoder();for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();fail(413,'Request too large.');}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();let input;try{input=JSON.parse(text);}catch{fail(400,'Invalid request.');}if(!input||!['quote','create'].includes(input.action))fail(400,'Unknown request.');
 const ip=request.headers.get('CF-Connecting-IP')||'local',bucket=Math.floor(Date.now()/60000),key=`${bucket}:start:${await digest(ip)}`;const rate=await env.SINGLES_DB.prepare('INSERT INTO score_rates(key,count) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key).first();if(rate.count>60)fail(429,'Too many requests. Please wait a minute.');
 const result=input.action==='quote'?await quoteMatch(input,loader):await createSelfMatch(env.SINGLES_DB,input,loader);
 return Response.json(result,{status:input.action==='create'?201:200,headers});
 }catch(e){return Response.json({error:e instanceof ScoreError?e.message:'The roster or scoring service is unavailable. Retry safely.'},{status:e.status||503,headers});}
}
