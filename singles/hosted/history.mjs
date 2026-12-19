import {purposes} from './purpose.mjs';
import {ScoreError} from './service.mjs';

// Read-only owner history. No roster binding or player invitation material is needed.
export async function matchHistory(db, params) {
  const status=params.get('status')||'final', query=(params.get('q')||'').trim();
  const offset=Number(params.get('offset')||0);
  if(!['final','review','playing','all'].includes(status)||query.length>100||!Number.isSafeInteger(offset)||offset<0) throw new ScoreError(400,'Invalid history filter.');
  const purpose=params.get('purpose')||'';if(purpose&&!purposes.includes(purpose)&&purpose!=='unlabeled')throw new ScoreError(400,'Invalid match purpose.');
  const clauses=[],args=[];
  if(purpose==='unlabeled')clauses.push("json_extract(state,'$.assignment.purpose') IS NULL");else if(purpose){clauses.push("json_extract(state,'$.assignment.purpose')=?");args.push(purpose);}
  if(status!=='all'){clauses.push("json_extract(state,'$.status')=?");args.push(status);}
  if(query){clauses.push("instr(lower(json_extract(state,'$.names') || ' ' || match_label || ' ' || coalesce(json_extract(state,'$.assignment.eventLabel'),'') || ' ' || coalesce(json_extract(state,'$.assignment.purpose'),'')),lower(?))>0");args.push(query);}
  const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
  const rows=(await db.prepare('SELECT id,match_label,state,created FROM score_matches'+where+' ORDER BY created DESC,id DESC LIMIT 51 OFFSET ?').bind(...args,offset).all()).results;
  return {matches:rows.slice(0,50).map(r=>{
    const s=JSON.parse(r.state);
    return {id:r.id,purpose:s.assignment?.purpose||'Unlabeled (older match)',label:r.match_label,event:s.assignment?.eventLabel||'Singles',created:r.created,
      submittedAt:s.status==='final'?[...(s.audit||[])].reverse().find(a=>a.action?.type==='approve')?.at||null:null,
      names:s.names,ratings:s.ratings,targets:s.targets,scores:s.scores,format:s.format,status:s.status,winner:s.winner,
      approvals:s.approvals,games:s.games.map(g=>({points:g.points,winner:g.winner}))};
  }),nextOffset:rows.length>50?offset+50:null};
}
