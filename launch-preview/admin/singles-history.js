const $=id=>document.getElementById(id);
const publicView=document.body.dataset.public==='true';
const statusNames={final:'Submitted · both confirmed',review:'Awaiting confirmation',playing:'In progress'};
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const date=x=>x?new Date(x).toLocaleString():'Not recorded';
let next=null,loaded=0,active={status:publicView?'all':'final',q:'',purpose:''};
const seen=new Set();
function card(m){
 const c=el('section','');c.className='card result';
 c.append(el('h2',m.names.join(' vs ')));c.append(el('p',m.purpose||'Unlabeled (older match)'));
 const score=el('p',`${m.scores[0]} – ${m.scores[1]} · ${m.format}-ball`);score.className='scoreline';c.append(score);
 c.append(el('p',`${statusNames[m.status]||m.status}${m.winner!==null?' · Winner: '+m.names[m.winner]:''}`));
 if(!publicView)c.append(el('p',`${m.event} · ${m.label.startsWith('Player-started ')?'Player-started match':m.label}`));
 c.append(el('p',`Started: ${date(m.created)}${m.status==='final'?' · Submitted: '+date(m.submittedAt):''}`));
 c.append(el('p',m.names.map((n,i)=>`${n}: Fargo ${m.ratings[i]} · race to ${m.targets[i]} · ${m.approvals.includes(i)?'confirmed':'not confirmed'}`).join(' | ')));
 const details=el('details','');details.append(el('summary',`View ${m.games.length} rack${m.games.length===1?'':'s'} and match ID`));
 if(m.games.length){const table=el('table','');const head=el('thead',''),hr=el('tr','');for(const t of ['Rack',...m.names]){const th=el('th',t);th.scope='col';hr.append(th);}head.append(hr);table.append(head);const body=el('tbody','');m.games.forEach((g,i)=>{const r=el('tr','');r.append(el('td',String(i+1)),...g.points.map((p,j)=>el('td',`${p}${g.winner===j?' · win':''}`)));body.append(r);});table.append(body);details.append(table);}else details.append(el('p','No completed racks.'));
 details.append(el('p','Match ID: '+m.id));c.append(details);return c;
}
async function load(more=false){
 const buttons=[$('filters').querySelector('button'),$('more')];buttons.forEach(b=>b.disabled=true);$('status').disabled=true;$('notice').textContent='Loading matches…';
 if(!more){active={status:$('status').value,q:$('search').value.trim(),purpose:$('purpose').value};next=null;loaded=0;seen.clear();$('results').replaceChildren();$('count').textContent='';$('more').hidden=true;}
 try{const params=new URLSearchParams({view:'history',...active,offset:String(more?next:0)});const response=await fetch((publicView?'/api/singles-results?':'/admin/api/singles?')+params,{headers:{'X-MDB-Editor':'1'},signal:AbortSignal.timeout(15000)});
 if(response.redirected||response.headers.get('Content-Type')?.includes('text/html'))throw Error('Sign in again through the singles desk, then refresh this page.');
 const data=await response.json();if(!response.ok)throw Error(data.error||'Could not load matches.');
 for(const m of data.matches)if(!seen.has(m.id)){seen.add(m.id);$('results').append(card(m));loaded++;}
 next=data.nextOffset;$('more').hidden=next===null;$('count').textContent=`${loaded} match${loaded===1?'':'es'} shown · newest started first`;
 $('notice').textContent=loaded?'':'No matches match these filters. Try another status or search.';
 }catch(e){$('notice').textContent=e.message+' Use Search / refresh to retry.';}finally{buttons.forEach(b=>b.disabled=false);$('status').disabled=false;}
}
$('filters').onsubmit=e=>{e.preventDefault();load();};$('purpose').onchange=()=>load();$('status').onchange=()=>load();$('more').onclick=()=>load(true);load();
