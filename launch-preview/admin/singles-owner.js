const $=id=>document.getElementById(id),endpoint='/admin/api/singles';let catalog;
const note=t=>$('notice').textContent=t;
let pending=JSON.parse(sessionStorage.getItem('singles-create')||'null');
async function request(body){const r=await fetch(endpoint,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-MDB-Editor':'1'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const d=await r.json();if(!r.ok){const e=Error(d.error);e.status=r.status;throw e;}return d;}
function breakerChoices(){
 $('firstBreaker').replaceChildren(new Option('Choose first breaker',''));
 for(const i of [0,1]){const entry=catalog?.entries.find(n=>n.id===$('p'+i).value);if(entry)$('firstBreaker').add(new Option(entry.name,String(i)));}
 // Preserve the exact interrupted request, including legacy requests without a breaker.
 $('firstBreaker').required=!pending;$('firstBreaker').disabled=!!pending;
 if(pending&&[0,1].includes(pending.firstBreaker))$('firstBreaker').value=String(pending.firstBreaker);
}
for(const i of [0,1])$('p'+i).addEventListener('change',breakerChoices);
function entrants(){for(const id of ['p0','p1']){$(id).replaceChildren();const blank=new Option('Choose checked-in player','');$(id).add(blank);for(const n of catalog.entries.filter(n=>n.event_id===$('event').value&&n.checked_in===1))$(id).add(new Option(n.name,n.id));}breakerChoices();}
async function load(){catalog=await request();const selected=$('event').value;$('event').replaceChildren();for(const e of catalog.events)$('event').add(new Option(e.label,e.id));if(selected)$('event').value=selected;entrants();$('matches').replaceChildren();for(const m of catalog.matches){const wrap=document.createElement('section');wrap.className='card';const title=document.createElement('h2');title.textContent=`${m.label} · ${m.state.names.join(' vs ')}`;const status=document.createElement('p');status.textContent=`${m.state.scores.join('–')} · ${m.state.status}`;const button=document.createElement('button');button.textContent='Reopen for correction';button.onclick=async()=>{const reason=prompt('Reason for correction (at least 5 characters):');if(!reason)return;try{await request({action:'reopen',matchId:m.id,id:crypto.randomUUID(),version:m.state.version,reason});await load();note('Reopened; both players must confirm the corrected result.');}catch(e){note(e.message);}};wrap.append(title,status,button);$('matches').append(wrap);}}
function invitations(id,tokens){document.querySelectorAll('[data-code-result][role="status"]').forEach(el=>el.replaceChildren());$('links').hidden=false;$('setup').hidden=true;tokens.forEach((t,i)=>{$('open'+i).href=$('link'+i).value=`${location.origin}/singles/#${new URLSearchParams({match:id,key:t})}`;});}
$('event').onchange=entrants;
$('setup').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{
 if(!pending&&!['0','1'].includes($('firstBreaker').value))throw Error('Choose which player breaks first.');
 if(!pending)pending={firstBreaker:Number($('firstBreaker').value),action:'create',id:crypto.randomUUID(),tokens:[crypto.randomUUID(),crypto.randomUUID()],eventId:$('event').value,purpose:$('purpose').value,label:$('label').value,entries:[$('p0').value,$('p1').value],ratings:[Number($('r0').value),Number($('r1').value)]};
 sessionStorage.setItem('singles-create',JSON.stringify(pending));const saved=await request(pending);invitations(saved.id,pending.tokens);sessionStorage.setItem('singles-last-invite',JSON.stringify({id:saved.id,tokens:pending.tokens}));pending=null;sessionStorage.removeItem('singles-create');await load();note('Match assigned. Share the two separate private links.');
 }catch(e){if(e.status&&e.status<500&&e.status!==429){pending=null;sessionStorage.removeItem('singles-create');breakerChoices();}note(e.message+(pending?' Retry will reuse the same match and invitations.':''));}finally{button.disabled=false;}};
$('new').onclick=()=>{$('setup').hidden=false;$('links').hidden=true;breakerChoices();};
load().then(()=>{if(pending){$('event').value=pending.eventId;entrants();$('label').value=pending.label;$('purpose').value=pending.purpose||'';pending.entries.forEach((id,i)=>{$('p'+i).value=id;$('r'+i).value=pending.ratings[i];});breakerChoices();note('An interrupted match creation is ready to retry with the original invitations.');}else{const last=JSON.parse(sessionStorage.getItem('singles-last-invite')||'null');if(last)invitations(last.id,last.tokens);}}).catch(e=>note(e.message));

for(const i of [0,1]){$("copy"+i).onclick=async()=>{try{await navigator.clipboard.writeText($("link"+i).value);note(`Player ${i+1} invitation copied. Send it privately to that player.`);}catch{$("link"+i).focus();$("link"+i).select();note("Copy the selected invitation, then paste it into the other phone browser.");}};}
