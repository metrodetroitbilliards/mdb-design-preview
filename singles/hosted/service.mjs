import {validatePurpose} from './purpose.mjs';
import {createMatch,applyAction} from '../engine.mjs';
export class ScoreError extends Error{constructor(status,message,state){super(message);this.status=status;this.state=state;}}
const fail=(status,message,state)=>{throw new ScoreError(status,message,state);};
export const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
// This adapter only SELECTs registration data. Do not add writes to this binding.
export async function roster(registration){
 return {events:await rows(registration,'SELECT id,label,discipline,starts FROM events ORDER BY starts'),
  entries:await rows(registration,"SELECT n.id,n.player_id,n.event_id,n.status,n.checked_in,p.name FROM entries n JOIN players p ON p.id=n.player_id WHERE n.status='confirmed' ORDER BY p.name")};
}
export async function createAssigned(db,registration,input,actor){
 if(!actor)fail(401,'Owner sign-in required.');
 if(!uuid(input.id)||!Array.isArray(input.tokens)||input.tokens.length!==2||!input.tokens.every(uuid)||input.tokens[0]===input.tokens[1])fail(400,'Invalid match invitation.');
 if(typeof input.eventId!=='string'||typeof input.label!=='string'||!input.label.trim()||input.label.length>60||/[\x00-\x1f]/.test(input.label))fail(400,'Select an event and enter a match/table label.');
 if(!Array.isArray(input.entries)||input.entries.length!==2||input.entries[0]===input.entries[1]||!input.entries.every(uuid))fail(400,'Choose two different registered entrants.');
 if(!Array.isArray(input.ratings)||input.ratings.length!==2)fail(400,'Enter two Fargo ratings.');
 const tokenHashes=await Promise.all(input.tokens.map(digest));
 const canonical={id:input.id,eventId:input.eventId,label:input.label.trim(),entries:input.entries,ratings:input.ratings,tokenHashes,actor,...(input.firstBreaker!==undefined?{firstBreaker:input.firstBreaker}:{}),...(input.purpose!==undefined?{purpose:input.purpose}:{})};
 const createHash=await digest(JSON.stringify(canonical));
 const existing=await db.prepare('SELECT * FROM score_matches WHERE id=?').bind(input.id).first();
 if(existing){if(existing.create_hash!==createHash)fail(409,'This match request has changed.');return {id:input.id,state:JSON.parse(existing.state),replayed:true};}
 if(![0,1].includes(input.firstBreaker))fail(400,'Choose which player breaks first.');
 const list=await roster(registration),event=list.events.find(e=>e.id===input.eventId);
 if(!event)fail(400,'Event not found.');
 const entrants=input.entries.map(id=>list.entries.find(n=>n.id===id&&n.event_id===event.id&&n.checked_in===1));
 if(entrants.some(n=>!n)||entrants[0].player_id===entrants[1].player_id)fail(409,'Both players must be confirmed and checked in for this event.');
 const format=Number(String(event.discipline).match(/^(8|9|10)/)?.[1]);
 let purpose;try{purpose=validatePurpose(input.purpose,format);}catch(e){fail(400,e.message);}
 let state;try{state=createMatch({format,names:entrants.map(n=>n.name),ratings:input.ratings,firstBreaker:input.firstBreaker});}catch(e){fail(400,e.message);}
 Object.assign(state,{assignment:{purpose,eventId:event.id,eventLabel:event.label,label:input.label.trim(),entryIds:input.entries,playerIds:entrants.map(n=>n.player_id),assignedAt:new Date().toISOString()}});
 try{await db.prepare('INSERT INTO score_matches(id,event_id,match_label,seat0,seat1,create_hash,state,created) VALUES(?,?,?,?,?,?,?,?)').bind(input.id,event.id,input.label.trim(),...tokenHashes,createHash,JSON.stringify(state),new Date().toISOString()).run();}
 catch(e){const retry=await db.prepare('SELECT * FROM score_matches WHERE id=?').bind(input.id).first();if(retry?.create_hash===createHash)return{id:input.id,state:JSON.parse(retry.state),replayed:true};if(/UNIQUE/i.test(e.message))fail(409,'That event already has this match label. Use a unique round/match label.');throw e;}
 return {id:input.id,state};
}
export function view(state){
 const result={...state,audit:state.audit.slice(-30)};
 if(state.assignment){result.assignment={...state.assignment};delete result.assignment.sourceSheet;}
 return result;
}
export async function authorized(db,id,token){
 if(!uuid(id)||typeof token!=='string'||token.length>100)fail(403,'A private player invitation is required.');
 const row=await db.prepare('SELECT * FROM score_matches WHERE id=?').bind(id).first(),hash=await digest(token);
 let seat=row?[row.seat0,row.seat1].indexOf(hash):-1;
 if(row&&seat<0){const claim=await db.prepare('SELECT seat FROM score_join_codes WHERE match_id=? AND claimed_hash=?').bind(id,hash).first();if(claim)seat=claim.seat;}
 if(seat<0)fail(403,'A private player invitation is required.');
 return {state:JSON.parse(row.state),seat};
}
export async function command(db,id,input,seat){
 if(!uuid(input.id)||!Number.isInteger(input.version)||!input.action||typeof input.action!=='object')fail(400,'Invalid score change.');
 const fingerprint=await digest(JSON.stringify({seat,version:input.version,action:input.action}));
 const get=async()=>{const r=await db.prepare('SELECT state FROM score_matches WHERE id=?').bind(id).first();if(!r)fail(404,'Match not found.');return JSON.parse(r.state);};
 const replay=async()=>{const row=await db.prepare('SELECT payload_hash FROM score_commands WHERE match_id=? AND id=?').bind(id,input.id).first();if(!row)return null;if(row.payload_hash!==fingerprint)fail(409,'This change ID was already used.');return {state:view(await get()),replayed:true};};
 const old=await replay();if(old)return old;
 const current=await get();if(current.version!==input.version)fail(409,'Score changed on another device. Review the refreshed score before trying again.',view(current));
 let next;
 if(seat==='owner'){
  if(input.action.type!=='reopen'||typeof input.action.reason!=='string'||input.action.reason.trim().length<5||input.action.reason.length>300)fail(400,'A correction reason of 5–300 characters is required.');
  next=structuredClone(current);next.version++;next.status=next.winner===null?'playing':'review';next.approvals=[];next.audit.push({version:next.version,seat:'owner',action:{type:'reopen',reason:input.action.reason.trim()},at:new Date().toISOString()});
 }else{try{next=applyAction(current,input.action,seat);}catch(e){fail(400,e.message);}}
 try{await db.prepare('INSERT INTO score_commands(match_id,id,expected,payload_hash,next_state,created) VALUES(?,?,?,?,?,?)').bind(id,input.id,input.version,fingerprint,JSON.stringify(next),new Date().toISOString()).run();}
 catch(e){const retry=await replay();if(retry)return retry;if(/stale_score_revision/.test(e.message))fail(409,'Score changed on another device. Review the refreshed score before trying again.',view(await get()));throw e;}
 return {state:view(next)};
}
export async function ownerMatches(db){return (await rows(db,'SELECT id,event_id,match_label,state FROM score_matches ORDER BY created DESC LIMIT 200')).map(r=>({id:r.id,eventId:r.event_id,label:r.match_label,state:view(JSON.parse(r.state))}));}
