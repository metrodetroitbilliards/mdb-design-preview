const $=id=>document.getElementById(id);
const pendingKey='singles-join-pending',savedKey='singles-join-last';
let pending=null,busy=false,storageOK=true;
const note=text=>$('joinNotice').textContent=text;
const normalize=value=>value.toUpperCase().replace(/[\s-]/g,'');
const validCode=code=>/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/.test(code);
function lock(){
 $('joinCode').readOnly=!!pending;
 $('joinSubmit').disabled=busy||!storageOK;
 $('joinSubmit').textContent=pending?'Retry joining':'Join match';
}
function ready(saved){
 $('joinForm').hidden=true;$('joined').hidden=false;
 $('joinedName').textContent='Joined as player '+(saved.seat+1)+'. Save your private scorecard link.';
 $('scorecard').href='/singles/#'+new URLSearchParams({match:saved.matchId,key:saved.token});
 $('scorecard').focus();
}
try{
 pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
 if(pending){$('joinCode').value=pending.code;note('An interrupted join is ready to retry in this browser tab.');}
 else{const saved=JSON.parse(localStorage.getItem(savedKey)||'null');if(saved)ready(saved);}
}catch{storageOK=false;note('Browser storage is unavailable. Enable it before joining so your invitation can be recovered.');}
lock();
$('joinForm').onsubmit=async event=>{
 event.preventDefault();if(busy||!storageOK)return;
 try{
  if(!pending){
   const code=normalize($('joinCode').value);
   if(!validCode(code)){note('Enter the 12-character player code. Spaces and dashes are optional.');return;}
   const next={action:'claim',code,token:crypto.randomUUID()};
   // Persist before the request. Every uncertain retry uses this exact credential.
   sessionStorage.setItem(pendingKey,JSON.stringify(next));pending=next;
  }
  busy=true;lock();note('Joining your scorecard…');
  const response=await fetch('/api/singles-join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending),signal:AbortSignal.timeout(10000)});
  const result=await response.json();
  if(!response.ok){
   if(response.status===403){sessionStorage.removeItem(pendingKey);pending=null;}
   note(result.error+(pending?' Retry in this browser tab uses the same invitation.':''));return;
  }
  const saved={matchId:result.matchId,seat:result.seat,token:pending.token};
  localStorage.setItem(savedKey,JSON.stringify(saved));
  sessionStorage.removeItem(pendingKey);pending=null;ready(saved);note('Joined successfully.');
 }catch{note('Joining was interrupted. Keep this browser tab open and retry; your original request is preserved when storage is available.');}
 finally{busy=false;lock();}
};
$('joinAnother').onclick=()=>{
 localStorage.removeItem(savedKey);$('joined').hidden=true;$('joinForm').hidden=false;
 $('joinCode').value='';note('');lock();$('joinCode').focus();
};

