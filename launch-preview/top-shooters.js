'use strict';
const menu=document.querySelector('.menu-toggle'),nav=document.querySelector('#main-nav');
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.setAttribute('aria-expanded','false');nav.classList.remove('open')}});
const filters=document.querySelector('#qualifier-filters'),search=document.querySelector('#search'),discipline=document.querySelector('#discipline');filters.hidden=false;
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function filter(){const tokens=normalize(search.value).split(' ').filter(Boolean);let count=0,divisions=0;document.querySelectorAll('.discipline').forEach(group=>{let groupCount=0;group.querySelectorAll('.division-card').forEach(card=>{let cardCount=0;card.querySelectorAll('tbody tr').forEach(row=>{const match=(!discipline.value||group.dataset.discipline===discipline.value)&&tokens.every(t=>normalize(row.dataset.player+' '+card.dataset.division).includes(t));row.hidden=!match;if(match)cardCount++});card.hidden=!cardCount;if(cardCount)divisions++;groupCount+=cardCount});group.hidden=!groupCount;count+=groupCount});document.querySelector('#result-count').textContent=count+' qualifying '+(count===1?'entry':'entries')+' across '+divisions+' '+(divisions===1?'division':'divisions');document.querySelector('#empty').hidden=count>0;}
search.addEventListener('input',filter);discipline.addEventListener('change',filter);document.querySelector('#reset').addEventListener('click',()=>{search.value='';discipline.value='';filter();search.focus()});

(()=>{const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};const date=e=>new Date(e.starts).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'America/New_York'});
function showRosters(catalog){
 const list=$('roster-list');list.replaceChildren();
 const dayKey=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
 const today=dayKey(Date.now()),isPast=e=>dayKey(e.starts)<today;
 const upcoming=node('section','','roster-upcoming'),past=node('details','','roster-past');upcoming.append(node('h3','Upcoming & today'));past.append(node('summary','Earlier event dates — signup history'));list.append(upcoming,past);
 const events=[...catalog.events].sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts));
 if(!events.some(e=>!isPast(e)))upcoming.append(node('p','No upcoming event dates are currently listed.','muted'));
 past.hidden=!events.some(isPast);
 for(const event of events){
  const entries=(catalog.signups||[]).filter(n=>n.event_id===event.id),card=node('details','','roster-card');card.open=!isPast(event);
  const summary=node('summary',''),title=node('span',event.discipline+' · '+date(event));
  const confirmed=entries.filter(n=>n.status==='confirmed').length;
  title.append(node('small',confirmed+' / '+(event.capacity??'—')+' confirmed · '+entries.length+' total signups'));
  summary.append(title);card.append(summary);
  if(!entries.length)card.append(node('p','No signups yet.','muted'));
  for(const [status,label] of [['confirmed','Confirmed'],['pending','Pending league review'],['waitlisted','Waitlisted']]){
   const group=entries.filter(n=>n.status===status);if(!group.length)continue;
   card.append(node('h3',label+' ('+group.length+')','roster-label '+status));const ul=node('ul','');
   for(const entry of group)ul.append(node('li',entry.name));card.append(ul);
  }
  (isPast(event)?past:upcoming).append(card);
 }
 $('roster-status').textContent='Updated '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET. Use Refresh list for the latest signups.';
}
async function refreshRosters(){
 $('refresh-rosters').disabled=true;
 try{const response=await fetch('/api/top-shooters',{cache:'no-store'});if(!response.ok)throw Error();const latest=await response.json();showRosters(latest);}
 catch{$('roster-status').textContent='Unable to refresh signup lists. Any names shown may be out of date. Please try again.';}
 finally{$('refresh-rosters').disabled=false;}
}
$('refresh-rosters').onclick=refreshRosters;


const tabs=[...document.querySelectorAll('[data-shooter-tab]')];let loaded=false;function activate(id){for(const tab of tabs){const selected=tab.dataset.shooterTab===id;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;document.getElementById(tab.getAttribute('aria-controls')).hidden=!selected;}if(id==='registered'&&!loaded){loaded=true;void refreshRosters();}}for(const tab of tabs){tab.onclick=()=>{history.replaceState(null,'','#'+tab.dataset.shooterTab);activate(tab.dataset.shooterTab);};tab.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?tabs.length-1:(tabs.indexOf(tab)+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[index].focus();tabs[index].click();};}window.addEventListener('hashchange',()=>activate(location.hash==='#registered'?'registered':'qualifiers'));activate(location.hash==='#registered'?'registered':'qualifiers');})();
