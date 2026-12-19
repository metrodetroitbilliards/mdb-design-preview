const $=id=>document.getElementById(id),selected=[null,null],timers=[],seq=[0,0];let quote,pending=JSON.parse(sessionStorage.getItem('singles-self-pending')||'null'),busy=false;
const note=t=>$('notice').textContent=t;
function invalidate(resetBreaker=true){quote=null;$('confirm').hidden=true;const previous=$('firstBreaker').value;$('firstBreaker').replaceChildren(new Option('Choose first breaker',''));selected.forEach((p,i)=>{if(p)$('firstBreaker').add(new Option(p.name,String(i)));});if(!resetBreaker)$('firstBreaker').value=previous;$('review').disabled=busy||selected.some(p=>!p)||selected[0]?.id===selected[1]?.id||!['0','1'].includes($('firstBreaker').value);}
$('firstBreaker').onchange=()=>invalidate(false);
for(const i of [0,1]){$('search'+i).oninput=()=>{selected[i]=null;$('picked'+i).textContent='';invalidate();clearTimeout(timers[i]);const q=$('search'+i).value.trim(),current=++seq[i];$('results'+i).replaceChildren();$('status'+i).textContent=q.length<2?'Enter at least two letters.':'Searching…';if(q.length<2)return;timers[i]=setTimeout(async()=>{try{const r=await fetch('/api/singles-roster?q='+encodeURIComponent(q),{signal:AbortSignal.timeout(15000)}),data=await r.json();if(current!==seq[i])return;if(!r.ok)throw Error(data.error);$('status'+i).textContent=data.players.length?'Select the correct player below.':'No match. Check spelling or ask the desk.';for(const p of data.players){const b=document.createElement('button');b.style.marginBottom='8px';b.textContent=`${p.name} · ${p.rating}`;b.onclick=()=>{if(busy)return;selected[i]=p;$('search'+i).value=p.name;$('picked'+i).textContent=`${p.name} · Fargo ${p.rating}`;$('results'+i).replaceChildren();$('status'+i).textContent='Selected';invalidate();if(selected[0]?.id===selected[1]?.id)note('Choose two different players.');else note('');};$('results'+i).append(b);}}catch(e){if(current===seq[i])$('status'+i).textContent=e.message;}},350);};}
$('format').onchange=()=>{if($('purpose').value&&$('purpose').value!=='Practice match'&&Number($('purpose').value.split('-')[0])!==Number($('format').value))$('purpose').value='';invalidate();};
$('purpose').onchange=()=>{if($('purpose').value&&$('purpose').value!=='Practice match')$('format').value=$('purpose').value.split('-')[0];invalidate();};
function lock(value){busy=value;for(const id of ['review','create','edit','format','purpose','search0','search1','firstBreaker'])$(id).disabled=value;if(!value)$('review').disabled=selected.some(p=>!p)||selected[0]?.id===selected[1]?.id||!['0','1'].includes($('firstBreaker').value);}
async function post(body){const r=await fetch('/api/singles-start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)}),data=await r.json();if(!r.ok){const e=Error(data.error);e.status=r.status;throw e;}return data;}
function showQuote(q){$('race').replaceChildren();q.players.forEach((p,i)=>{const c=document.createElement('div');c.className='card';const n=document.createElement('h2'),r=document.createElement('p'),t=document.createElement('div');n.textContent=p.name;r.textContent='Fargo '+p.rating;t.className='total';t.textContent=q.targets[i];c.append(n,r,t);const label=document.createElement('div');label.textContent='Race to';c.prepend(label);$('race').append(c);});$('freshness').textContent=`${q.purpose} · ${q.format}-ball · First breaker: ${q.players[q.firstBreaker]?.name||'not recorded'} · MasterRoster checked ${new Date(q.updatedAt).toLocaleTimeString()}`;$('confirm').hidden=false;$('choose').hidden=true;}
$('review').onclick=async()=>{lock(true);note('Checking current roster ratings…');try{if(!['0','1'].includes($('firstBreaker').value))throw Error('Choose which player breaks first.');quote=await post({action:'quote',firstBreaker:Number($('firstBreaker').value),purpose:$('purpose').value,format:Number($('format').value),players:selected.map(p=>p.id)});showQuote(quote);note('');}catch(e){note(e.message);}finally{lock(false);}};
$('edit').onclick=()=>{$('choose').hidden=false;invalidate();};
let readyMatch,codeBusy=false;
function showJoinCode(saved){
 $('codeResult1').textContent=saved.joinCode.code;
 $('codeStatus').textContent=`${saved.names[1]} joins on this website using this code. Expires ${new Date(saved.joinCode.expiresAt).toLocaleTimeString()}.`;
 $('refreshCode').textContent='Make a new code';
}
async function ensureJoinCode(saved,renew=false){
 if(codeBusy||readyMatch!==saved)return;
 if(!renew&&saved.joinCode?.expiresAt>Date.now()){showJoinCode(saved);return;}
 codeBusy=true;$('refreshCode').disabled=true;$('codeResult1').textContent='';
 $('codeStatus').textContent='Your match is ready. Making your opponent’s join code…';
 try{
  const response=await fetch('/api/singles-join',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+saved.tokens[1]},
   body:JSON.stringify({action:'issue',matchId:saved.id,seat:1}),signal:AbortSignal.timeout(10000)});
  const data=await response.json();if(!response.ok){const error=Error(data.error);error.status=response.status;throw error;}
  if(readyMatch!==saved)return;
  saved.joinCode={code:data.code,expiresAt:data.expiresAt};
  showJoinCode(saved);
  try{sessionStorage.setItem('singles-self-last',JSON.stringify(saved));}
  catch{$('codeStatus').textContent+=' Keep this page open; this code could not be saved for refresh.';}
 }catch(e){
  if(readyMatch!==saved)return;
  delete saved.joinCode;
  try{sessionStorage.setItem('singles-self-last',JSON.stringify(saved));}catch{}
  $('codeStatus').textContent=e.status===409?'This seat is already joined or the match is finalized. Open your scorecard to continue.':
   'Your match was created. The join code is not ready yet. Retry the code here; do not create another match.';
  $('refreshCode').textContent='Retry join code';
 }finally{codeBusy=false;$('refreshCode').disabled=false;}
}
function ready(saved){
 readyMatch=saved;$('choose').hidden=true;$('confirm').hidden=true;$('ready').hidden=false;$('readyNames').textContent=saved.names.join(' vs ');
 const links=saved.tokens.map(token=>`${location.origin}/singles/#${new URLSearchParams({match:saved.id,key:token})}`);
 $('mine').href=links[0];$('opponent').value=$('theirs').href=links[1];$('share').hidden=!navigator.share;
 return ensureJoinCode(saved);
}
$('refreshCode').onclick=()=>readyMatch&&ensureJoinCode(readyMatch,true);
$('create').onclick=async()=>{if(busy)return;if(!pending){if(!quote)return;pending={action:'create',id:crypto.randomUUID(),tokens:[crypto.randomUUID(),crypto.randomUUID()],format:quote.format,firstBreaker:quote.firstBreaker,purpose:quote.purpose,players:quote.players.map(p=>p.id),fingerprint:quote.fingerprint};sessionStorage.setItem('singles-self-pending',JSON.stringify(pending));sessionStorage.setItem('singles-self-quote',JSON.stringify(quote));}lock(true);note('Starting shared match…');try{const made=await post(pending);const saved={id:made.id,tokens:pending.tokens,names:made.state.names};sessionStorage.setItem('singles-self-last',JSON.stringify(saved));sessionStorage.removeItem('singles-self-pending');sessionStorage.removeItem('singles-self-quote');pending=null;await ready(saved);note('');}catch(e){if(e.status&&e.status<500&&e.status!==429){pending=null;sessionStorage.removeItem('singles-self-pending');$('choose').hidden=false;invalidate();note(e.message+' Review the match again.');}else{note(e.message+' Tap Retry start; it will not create a duplicate.');$('create').textContent='Retry start';$('edit').hidden=true;}}finally{lock(false);}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('opponent').value);note('Opponent invitation copied.');}catch{$('opponent').focus();$('opponent').select();note('Copy the selected invitation and send it to your opponent.');}};
$('share').onclick=()=>navigator.share({title:'Your singles scorecard',text:'Open your private scoring invitation.',url:$('opponent').value}).catch(e=>{if(e.name!=='AbortError')note('Use Copy opponent invitation instead.');});
$('another').onclick=()=>{sessionStorage.removeItem('singles-self-last');location.reload();};
if(pending){quote=JSON.parse(sessionStorage.getItem('singles-self-quote')||'null');if(quote)showQuote(quote);else{$('choose').hidden=true;$('confirm').hidden=false;}$('create').textContent='Retry start';$('edit').hidden=true;note('A match start was interrupted. Retry uses the same match and invitations.');}else{const last=JSON.parse(sessionStorage.getItem('singles-self-last')||'null');if(last)ready(last);}
