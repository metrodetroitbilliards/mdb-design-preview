const $=id=>document.getElementById(id);
const api=()=>'/api/singles?match='+encodeURIComponent(matchId);
let state,seat,matchId,token,connected=false,busy=false,pending,selectedPlayer=0;
const notice=t=>$('notice').textContent=t;
const credentials=()=>({Authorization:`Bearer ${token}`,'Content-Type':'application/json'});
const key=()=>`ts-pending-${matchId}-${seat}`;
let entry=null,needsRefresh=false;
function closeEntry(){
 const back=entry?.back;entry=null;
 if($('scoreEntry'))$('scoreEntry').hidden=true;
 render();
 let target=back&&document.querySelector(back);
 const collapsed=target?.closest('details:not([open])');
 if(collapsed)target=collapsed.querySelector('summary');
 if(target&&!target.disabled&&!target.closest('[hidden]'))target.focus();
 else {$('summary').setAttribute('tabindex','-1');$('summary').focus();}
}
function requestEntry(type,winner){
 if(!state||!connected||busy||pending||needsRefresh||entry)return;
 if(type==='manual'||type==='tracked'){if(state.winner!==null||![0,1].includes(winner))return;}
 if(type==='undo'&&$('undo').disabled)return;
 if(type==='approve'&&$('approve').disabled)return;
 const back=type==='undo'?'#undo':type==='approve'?'#approve':type==='tracked'?'#ballTracker > .primary':
  state.format===8?`#controls > div:nth-child(${winner+1}) .win`:`#ballTracker details button:nth-of-type(${winner+1})`;
 entry={type,winner,version:state.version,back};
 let panel=$('scoreEntry');
 if(!panel){
  panel=document.createElement('section');panel.id='scoreEntry';panel.className='card';panel.setAttribute('aria-labelledby','entryTitle');
  const title=document.createElement('h2');title.id='entryTitle';
  const detail=document.createElement('p');detail.id='entryDetail';
  const form=document.createElement('form');form.id='entryForm';
  const label=document.createElement('label');label.id='entryLabel';label.htmlFor='entryScore';
  const input=document.createElement('input');input.id='entryScore';input.type='number';input.min='0';input.step='1';input.inputMode='numeric';
  const feedback=document.createElement('p');feedback.id='entryFeedback';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const save=document.createElement('button');save.id='entrySave';save.type='submit';save.className='primary';
  const cancel=document.createElement('button');cancel.id='entryCancel';cancel.type='button';cancel.textContent='Cancel';cancel.onclick=closeEntry;
  form.append(label,input,feedback,save,cancel);form.onsubmit=submitEntry;
  panel.append(title,detail,form);$('controls').before(panel);
 }
 panel.hidden=false;
 const manual=type==='manual',rack=manual||type==='tracked';
 $('entryTitle').textContent=rack?'Review rack '+(state.games.length+1):type==='undo'?'Undo last rack?':'Confirm final result?';
 $('entryDetail').textContent=rack?
  state.names[winner]+' wins 14 points. '+(manual?'Enter eligible points for the other player.':'Other player: '+state.names[1-winner]+' · '+state.rack[1-winner]+' points. Confirm all recorded balls are eligible.'):
  type==='undo'?'Both players will see this correction. The previous rack draft will be restored.':
  state.names.join(' vs ')+' · '+state.scores.join(' – ')+'. Confirm the scoring, including any deferred winning-ball points. Both players must approve.';
 $('entryLabel').textContent=manual?state.names[1-winner]+' points (0–'+({8:7,9:8,10:9})[state.format]+')':'';
 $('entryLabel').hidden=!manual;$('entryScore').hidden=!manual;$('entryScore').required=manual;
 $('entryScore').max=String(({8:7,9:8,10:9})[state.format]);
 $('entryScore').value=manual?String(state.rack[1-winner]):'';
 $('entryFeedback').textContent='';
 $('entrySave').textContent=rack?'Save rack':type==='undo'?'Undo rack':'Confirm result';
 render();(manual?$('entryScore'):$('entrySave')).focus();
 panel.scrollIntoView?.({block:'nearest'});
}
function updateEntry(){
 if(!entry)return;
 const stale=entry.version!==state.version;
 $('entrySave').disabled=stale||!connected||busy||!!pending||needsRefresh;
 $('entryScore').disabled=stale||!connected||busy||!!pending||needsRefresh;
 if(stale)$('entryFeedback').textContent='The score changed. Cancel and review the updated score before confirming again.';
 else if(!connected)$('entryFeedback').textContent='Disconnected. Your draft is kept here; wait for reconnection.';
 else if($('entryFeedback').textContent.startsWith('Disconnected.'))$('entryFeedback').textContent='';
}
async function submitEntry(event){
 event.preventDefault();
 if(!entry)return;
 if(entry.version!==state.version||!connected||busy||pending||needsRefresh){updateEntry();return;}
 let action;
 if(entry.type==='manual'){
  const raw=$('entryScore').value.trim(),loserScore=Number(raw),limit=({8:7,9:8,10:9})[state.format];
  if(!raw||!Number.isInteger(loserScore)||loserScore<0||loserScore>limit){
   $('entryFeedback').textContent='Enter a whole-number score from 0 to '+limit+'.';return;
  }
  action={type:'finishRack',winner:entry.winner,loserScore};
 }else if(entry.type==='tracked')action={type:'finishRack',winner:entry.winner,tracked:true};
 else action={type:entry.type};
 entry=null;$('scoreEntry').hidden=true;
 return act(action);
}

let scoreView;
function render(){
 if(!state)return;
 $('match').hidden=false;
 $('connection').setAttribute('role','status');$('connection').setAttribute('aria-live','polite');
 $('connection').textContent=busy?'Saving · please wait':!connected?'Disconnected · scoring paused':needsRefresh?'Refreshing · scoring paused':pending?'Unconfirmed change · use Retry':'Live · score changes are shared';
 updateEntry();
 $('summary').textContent=`${state.assignment?.purpose||'Unlabeled (older match)'} · ${state.format}-ball · Short race · ${state.status==='final'?'Result confirmed by both players':state.winner!==null?'Result awaiting both players':'Rack '+(state.games.length+1)} · You: ${state.names[seat]}`;
 const breaker=[0,1].includes(state.firstBreaker)?(state.firstBreaker+state.games.length)%2:null;
 $('breaker').textContent=state.winner!==null?'Match complete · no active breaker':breaker===null?'Breaker unknown · not recorded for this match':`Breaking: ${state.names[breaker]} · Rack ${state.games.length+1}`;
 const matchWinner=[0,1].includes(state.winner)?state.winner:null;
 const resultText=matchWinner===null?'':`Match winner: ${state.names[matchWinner]} · ${state.scores[matchWinner]} points. ${state.status==='final'?'Finalized — confirmed by both players.':'Awaiting player approval — both players must confirm.'}`;
 // Keep the live region stable during polling; announce only changed results.
 if($('winnerStatus').textContent!==resultText)$('winnerStatus').textContent=resultText;
 const hill=state.targets.every((t,i)=>t-state.scores[i]<=14);
 $('rackInfo').textContent=state.winner!==null?(state.status==='final'?'Final result confirmed by both players.':'Review the match result. Both players must confirm.'):hill?'Both on the hill: the winner of this rack wins the match.':'To enter a completed rack, tap its winner and enter the other player’s score. Winner receives 14. Ball-by-ball controls are optional.';
 // Clearing unchanged scorecards above the tracker can temporarily shrink the
 // page enough for a mobile browser to clamp the player's scroll position.
 const nextView=JSON.stringify([state.names,state.scores,state.targets,state.ratings,matchWinner,state.games]);
 const refreshScores=scoreView!==nextView;
 if(refreshScores)$('scores').replaceChildren();
 if(state.format===8)$('controls').replaceChildren();
 for(let i=0;i<2;i++){
  if(refreshScores){
   const card=document.createElement('div');card.className='card';
   if(i===matchWinner){
    card.classList.add('match-winner');
    const badge=document.createElement('div');badge.className='winner-badge';badge.textContent='Match winner';card.append(badge);
   }
   for(const [cls,text] of [['name',state.names[i]],['total',state.scores[i]],['target',`Race to ${state.targets[i]}`],['rating',`Fargo ${state.ratings[i]}`]]){const el=document.createElement('div');el.className=cls;el.textContent=text;card.append(el);}$('scores').append(card);
  }
  if(state.format!==8)continue;
  const control=document.createElement('div'),pts=document.createElement('div'),taps=document.createElement('div');pts.className='points';pts.textContent=`This rack: ${state.rack[i]}`;taps.className='taps';
  for(const delta of [-1,1]){const b=document.createElement('button');b.textContent=delta===1?'+':'−';b.setAttribute('aria-label',`${delta===1?'Add':'Remove'} point ${state.names[i]}`);b.onclick=()=>act({type:'point',player:i,delta});b.disabled=!connected||busy||!!pending||!!entry||needsRefresh||state.winner!==null;taps.append(b);}
  const win=document.createElement('button');win.className='win';win.textContent=`${state.names[i]} wins rack`;win.disabled=!connected||busy||!!pending||!!entry||needsRefresh||state.winner!==null;win.onclick=()=>requestEntry('manual',i);
  control.append(pts,taps,win);$('controls').append(control);
 }
 scoreView=nextView;
 renderBalls();
 if(refreshScores){
  $('history').replaceChildren();state.games.forEach((g,i)=>{const li=document.createElement('li');li.textContent=`Rack ${i+1}: ${g.points.join(' – ')} · ${state.names[g.winner]} won · Breaker: ${[0,1].includes(g.breaker)?state.names[g.breaker]:'unknown'}`;$('history').append(li);});
 }
 $('audit').replaceChildren();state.audit.slice(-10).reverse().forEach(a=>{const li=document.createElement('li');li.textContent=`#${a.version} · ${a.seat==='owner'?'Tournament desk':state.names[a.seat]} · ${a.action.type}`;$('audit').append(li);});
 $('undo').disabled=!connected||busy||!!pending||!!entry||needsRefresh||!state.games.length||state.status==='final'||state.rack.some(Boolean)||state.balls?.some(x=>x!==null);
 $('approve').hidden=state.winner===null;$('approve').disabled=!connected||busy||!!pending||!!entry||needsRefresh||state.approvals.includes(seat)||state.status==='final';
 $('approve').textContent=state.approvals.includes(seat)?'Your confirmation saved':'Confirm final result';
 $('retry').hidden=!pending;$('retry').disabled=!connected||busy;
}
// Build the controls once per format. Refresh their state on saves and polls
// without emptying the tracker or replacing the button the player just tapped.
let tracker;
function renderBalls(){
 let root=$('ballTracker');
 if(!root){
  root=document.createElement('section');root.id='ballTracker';$('controls').before(root);
 }
 root.hidden=state.format===8;
 $('controls').hidden=!root.hidden;
 if(root.hidden)return;
 if(!tracker||tracker.format!==state.format)tracker=buildTracker(root,state.format);
 tracker.update(!connected||busy||!!pending||!!entry||needsRefresh||state.winner!==null);
}

function buildTracker(root,format){
 const manualOpen=!!root.querySelector('details[open]');
 const title=document.createElement('h2');
 const tip=document.createElement('p');
 tip.textContent='Select a player, then tap their pocketed balls. Tap an assigned ball to return it to the table. Finish only after the rack is legally complete. The final ball cannot be marked dead; leave it on the table or assign it to a player.';
 const picks=document.createElement('div');picks.className='ball-picks';
 const players=[0,1,'dead'].map(player=>{
  const button=document.createElement('button');button.type='button';
  button.onclick=()=>{
   if(button.disabled)return;
   selectedPlayer=player;renderBalls();
  };
  picks.append(button);
  return disabled=>{
   const name=player==='dead'?'Dead / no point':state.names[player];
   if(button.textContent!==name)button.textContent=name;
   button.setAttribute('aria-pressed',String(selectedPlayer===player));
   button.disabled=disabled;
  };
 });
 root.replaceChildren(title,tip,picks);
 const rows=new Map();
 for(const owner of [0,null,1,'dead']){
  const area=document.createElement('div'),label=document.createElement('div');
  const row=document.createElement('div');
  area.className='ball-area';row.className='ball-row';
  area.append(label,row);root.append(area);
  rows.set(owner,{label,row});
 }
 const colors=['#e5b900','#2267c8','#ca3434','#773aa6','#d87118','#238044','#842c3c','#151515','#e5b900','#2267c8'];
 const balls=Array.from({length:format},(_,i)=>{
  const button=document.createElement('button');button.type='button';
  button.className='pool-ball'+(i>=8?' striped':'');
  button.style.setProperty('--ball',colors[i]);
  button.innerHTML=`<span>${i+1}</span>`;
  button.onclick=()=>{
   if(button.disabled)return;
   const owner=state.balls?.[i]??null;
   return act({type:'ball',ball:i+1,player:owner===null?selectedPlayer:null});
  };
  function update(disabled){
   const owner=state.balls?.[i]??null;
   const deadFinal=owner===null&&i===format-1&&selectedPlayer==='dead';
   button.disabled=disabled||deadFinal;
   if(deadFinal)button.setAttribute('aria-label',`Ball ${i+1} on table — final ball cannot be marked dead`);
   else button.setAttribute('aria-label',`Ball ${i+1}${owner===null?' on table':', return to table'}`);
   const {row}=rows.get(owner);
   if(button.parentNode!==row){
    // Insert in number order, leaving every other ball in place.
    const next=balls.slice(i+1).find(b=>b.button.parentNode===row);
    row.insertBefore(button,next?.button??null);
   }
  }
  return {button,update};
 });
 const finish=document.createElement('button');finish.type='button';
 finish.className='primary';finish.textContent='Finish rack';
 finish.onclick=()=>requestEntry('tracked',state.balls?.[format-1]);
 const manual=document.createElement('details');
 if(manualOpen)manual.setAttribute('open','');
 const summary=document.createElement('summary');summary.textContent='Enter rack totals instead';
 manual.append(summary);
 const totals=[0,1].map(i=>{
  const button=document.createElement('button');button.type='button';
  button.onclick=()=>requestEntry('manual',i);
  manual.append(button);return button;
 });
 root.append(finish,manual);

 function update(disabled){
  const winner=state.balls?.[format-1];
  title.textContent=`Score rack ${state.games.length+1}`;
  for(const refresh of players)refresh(disabled);
  for(const [owner,{label}] of rows){
   label.textContent=owner===null?'On the table':owner==='dead'?'Dead / no point':`${state.names[owner]} · ${winner===owner?14:state.rack[owner]} points`;
  }
  for(const ball of balls)ball.update(disabled);
  finish.disabled=disabled||![0,1].includes(winner);
  totals.forEach((button,i)=>{
   button.textContent=`Enter ${state.names[i]} win`;button.disabled=disabled;
  });
 }
 return {format,update};
}
function accept(s){if(!state||s.version>=state.version){state=s;needsRefresh=false;}render();}
async function openMatch(){
 const response=await fetch(api(),{headers:credentials(),signal:AbortSignal.timeout(8000)});const data=await response.json();if(!response.ok){const error=Error(data.error);error.status=response.status;throw error;}
 seat=data.seat;pending=JSON.parse(localStorage.getItem(key())||'null');accept(data.state);
 connected=true;render();setTimeout(poll,1000);
 if(pending)notice('An interrupted change needs review. Retry sends the same change ID, so it cannot be counted twice.');
 // Give the one-line save status its space before the first ball is tapped.
 else if(state.format!==8)notice('Ready to score.');
}
async function poll(){
 try{const r=await fetch(api(),{headers:credentials(),signal:AbortSignal.timeout(5000)});const d=await r.json();if(!r.ok)throw Error(d.error);
  // Unchanged background polls must not replace the keyboard-focused controls.
  const reconnecting=!connected;connected=true;
  if(reconnecting||needsRefresh||!state||d.state.version>state.version)accept(d.state);}
 catch{connected=false;render();}
 finally{setTimeout(poll,document.hidden?4000:1000);}
}
async function act(action){
 if(!connected||busy||needsRefresh)return;
 if(pending&&action){notice('Resolve the pending change with Retry before entering another score.');return;}
 if(!pending){
  if(!action)return;
  const next={id:crypto.randomUUID(),version:state.version,action};
  try{localStorage.setItem(key(),JSON.stringify(next));}
  catch{notice('Unable to save recovery data. No change was sent. Enable browser storage and try again.');return;}
  pending=next;
 }
 busy=true;notice('Saving change…');render();
 try{
  const response=await fetch(api(),{method:'POST',headers:credentials(),body:JSON.stringify(pending),signal:AbortSignal.timeout(10000)});
  const data=await response.json();
  if(response.status>=500||response.status===429){notice((data.error||'Scoring is temporarily unavailable.')+' Your exact change is retained for Retry.');return;}
  if(data.state)accept(data.state);
  if(response.status===409&&!data.state)needsRefresh=true;
  try{localStorage.removeItem(key());}
  catch{notice('Response received, but recovery storage could not be cleared. Use Retry to safely check this same change.');return;}
  pending=null;
  if(response.status===409)notice((data.error||'The score changed.')+' Your change was not applied. Review the latest score and enter it again if still needed.');
  else notice(response.ok?(data.replayed?'Previous change confirmed — not counted twice.':'Change saved.'):(data.error||'Change rejected.'));
 }catch{notice('Connection interrupted. This change may have saved. Use Retry to check the same change safely.');}
 finally{busy=false;render();}
}
const route=new URLSearchParams(location.hash.slice(1));
window.addEventListener('hashchange',()=>{connected=false;document.getElementById('match').hidden=true;location.reload();},{once:true});
async function connectInvitation(){
 try{await openMatch();}
 catch(e){connected=false;render();if(e.status&&e.status<500&&e.status!==429){notice(e.message);return;}notice(e.message+' Reconnecting automatically…');setTimeout(connectInvitation,3000);}
}
if(route.has('match')&&route.has('key')){matchId=route.get('match');token=route.get('key');connectInvitation();}
else notice('Start a new match, join with a code, or open your private scorecard link to resume play.');
$('undo').onclick=()=>requestEntry('undo');
$('approve').onclick=()=>requestEntry('approve');
$('retry').onclick=()=>act();
