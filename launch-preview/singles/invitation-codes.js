// Works with player-start and owner invitation inputs. No automatic network calls.
for(const button of document.querySelectorAll('[data-code-for]')){
 let busy=false;
 button.onclick=async()=>{
  if(busy)return;
  const input=document.getElementById(button.dataset.codeFor);
  const result=document.getElementById(button.dataset.codeResult);
  const invitation=input.value;
  result.replaceChildren();busy=true;button.disabled=true;
  try{
   if(!input.value)throw Error('Create a match first.');
   const route=new URLSearchParams(new URL(input.value,location.origin).hash.slice(1));
   const matchId=route.get('match'),token=route.get('key');
   if(!matchId||!token)throw Error('A private player invitation is required.');
   const response=await fetch('/api/singles-join',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({action:'issue',matchId,seat:Number(button.dataset.codeSeat)}),
    signal:AbortSignal.timeout(10000)});
   const data=await response.json();if(input.value!==invitation)return;if(!response.ok)throw Error(data.error);
   const label=document.createElement('strong');label.textContent=data.name+' — player '+(data.seat+1);
   const code=document.createElement('div');code.textContent=data.code;code.className='player-join-code';
   const help=document.createElement('p');help.textContent='Send this code only to this player. Expires '+new Date(data.expiresAt).toLocaleTimeString()+'. Creating another code replaces the unclaimed code.';
   const link=document.createElement('a');link.href='/singles/join.html';link.textContent='Enter a player code';
   result.append(label,code,help,link);
  }catch(e){if(input.value!==invitation)return;result.textContent=e.message+' You may retry creating a code; an earlier unclaimed code will be replaced. Existing private links still work.';}
  finally{busy=false;button.disabled=false;}
 };
}

