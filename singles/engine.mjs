import { shortRace } from './race.mjs';
export const cap = format => ({8:7,9:8,10:9})[format];
// Legacy saved matches have no firstBreaker: never infer their historical breaker.
export const currentBreaker = state => [0,1].includes(state.firstBreaker)
  ? (state.firstBreaker + state.games.length) % 2 : null;
export function createMatch(input) {
  if (!cap(input.format)) throw Error('Choose 8, 9 or 10 ball.');
  if (!Array.isArray(input.names) || input.names.length !== 2 || !input.names.every(n=>typeof n==='string' && n.trim() && n.length<=80)) throw Error('Two player names are required.');
  if (![0,1].includes(input.firstBreaker)) throw Error('Choose which player breaks first.');
  const targets=shortRace(...input.ratings);
  return {names:input.names.map(n=>n.trim()),ratings:input.ratings,targets,format:input.format,firstBreaker:input.firstBreaker,version:0,rack:[0,0],games:[],scores:[0,0],winner:null,approvals:[],status:'playing',audit:[]};
}
export function applyAction(current, action, seat) {
  const s=structuredClone(current);
  if (s.status==='final') throw Error('Match is finalized.');
  if(action.type==='ball') {
    if(s.format===8 || s.winner!==null) throw Error('Ball tracker is only available during a 9/10-ball rack.');
    if(!Number.isInteger(action.ball)||action.ball<1||action.ball>s.format||![null,0,1,'dead'].includes(action.player)) throw Error('Invalid ball assignment.');
    if(action.ball===Number(s.format) && action.player==='dead') throw Error('The final ball cannot be marked dead. Leave it on the table or assign it to a player.');
    if(!s.balls && s.rack.some(Boolean)) throw Error('Finish the manually entered rack before using the tracker.');
    s.balls ||= Array(s.format).fill(null);
    s.balls[action.ball-1]=action.player;
    s.rack=[0,1].map(player=>s.balls.slice(0,-1).filter(x=>x===player).length);
  } else if (action.type==='point') {
    if(s.balls?.some(x=>x!==null)) throw Error('Use the ball tracker to correct this rack.');
    if(s.winner!==null) throw Error('Review the result or undo the last rack.');
    if(![0,1].includes(action.player)||![1,-1].includes(action.delta)) throw Error('Invalid score change.');
    const n=s.rack[action.player]+action.delta;
    if(n<0 || n>cap(s.format)) throw Error('Score outside rack limits.');
    if(s.format!==8 && s.rack[1-action.player]+n>cap(s.format)) throw Error('Too many scoring balls in this rack.');
    s.rack[action.player]=n;
  } else if(action.type==='finishRack') {
    if(s.winner!==null || ![0,1].includes(action.winner)) throw Error('Invalid rack winner.');
    const w=action.winner;
    if(action.tracked && (!s.balls || s.balls[s.format-1]!==w)) throw Error('Assign the winning ball to the rack winner first.');
    if(action.loserScore!==undefined){
      if(!Number.isInteger(action.loserScore)||action.loserScore<0||action.loserScore>cap(s.format)) throw Error('Invalid losing rack score.');
      s.rack=[0,0];s.rack[1-w]=action.loserScore;
    }
    const points=[...s.rack]; points[w]=14;
    const hill=s.targets.every((t,i)=>t-s.scores[i]<=14);
    s.games.push({points,winner:w,breaker:currentBreaker(s),draft:[...s.rack],balls:action.tracked?structuredClone(s.balls):null,by:seat});
    delete s.balls;
    s.scores=s.scores.map((n,i)=>n+points[i]); s.rack=[0,0];
    if(hill) s.winner=w;
    else {const reached=s.scores.map((n,i)=>n>=s.targets[i]); s.winner=reached[w]?w:reached[1-w]?1-w:null;}
    s.status=s.winner===null?'playing':'review';
  } else if(action.type==='undo') {
    if(!s.games.length || s.rack.some(Boolean)||s.balls?.some(x=>x!==null)) throw Error('Clear current rack points before undoing the previous rack.');
    const g=s.games.pop(); s.scores=s.scores.map((n,i)=>n-g.points[i]);s.rack=g.draft;s.winner=null;s.status='playing';
    if(g.balls)s.balls=structuredClone(g.balls);else delete s.balls;
  } else if(action.type==='approve') {
    if(s.winner===null) throw Error('No completed match to approve.');
    if(!s.approvals.includes(seat))s.approvals.push(seat);
    if(s.approvals.length===2)s.status='final';
  } else throw Error('Unknown action.');
  if(action.type!=='approve')s.approvals=[];
  s.version++;s.audit.push({version:s.version,seat,action,at:new Date().toISOString()});
  return s;
}
