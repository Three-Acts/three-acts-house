export const statuses={draft:'Draft',review:'In review',approved:'Approved',publishing:'Publishing',published:'Published',blocked:'Needs attention',cancelled:'Cancelled'};
export const channels=['LinkedIn','Instagram','X'];
export const initials={LinkedIn:'in',Instagram:'◎',X:'𝕏'};
export const fmtDate=d=>new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'}).format(new Date(d));
export const inSast=d=>d?new Date(new Date(d).getTime()+7200000).toISOString().slice(0,16):'';
export const startOfDay=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Africa/Johannesburg'});
export const addDays=(day,amount)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+amount);return d.toISOString().slice(0,10)};
export const scheduledDay=d=>inSast(d).slice(0,10);
export function weekOf(day){
 const dow=new Date(day+'T00:00:00Z').getUTCDay(),start=addDays(day,-((dow+6)%7));
 return Array.from({length:7},(_,i)=>addDays(start,i));
}
