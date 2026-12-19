export const purposes=['8-ball Top Shooter','9-ball Top Shooter','10-ball Top Shooter','Practice match'];
export function validatePurpose(purpose,format){
 if(!purposes.includes(purpose))throw Error('Choose what this match is for. Refresh the start page if the match label is missing.');
 if(purpose!=='Practice match'&&Number(purpose.split('-')[0])!==format)throw Error('The Top Shooter label must match the game format.');
 return purpose;
}
