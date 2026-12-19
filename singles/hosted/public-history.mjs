import {matchHistory} from './history.mjs';
export async function publicHistoryRoute({request,env}){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(request.method!=='GET')return Response.json({error:'Results are view-only.'},{status:405,headers:{...headers,Allow:'GET'}});
 try{
 if(env.SINGLES_ENABLED!=='1'||!env.SINGLES_DB)return Response.json({error:'Scores are temporarily unavailable.'},{status:503,headers});
 const params=new URL(request.url).searchParams;if(!params.has('status'))params.set('status','all');
 const result=await matchHistory(env.SINGLES_DB,params);
 // Explicit projection: never return private invitation, roster, audit or owner-label fields.
 return Response.json({matches:result.matches.map(m=>({id:m.id,purpose:m.purpose,label:'',event:m.purpose,created:m.created,submittedAt:m.submittedAt,names:m.names,ratings:m.ratings,targets:m.targets,scores:m.scores,format:m.format,status:m.status,winner:m.winner,approvals:m.approvals,games:m.games})),nextOffset:result.nextOffset},{headers});
 }catch(e){return Response.json({error:e.status===400?e.message:'Scores are temporarily unavailable.'},{status:e.status||503,headers});}
}
