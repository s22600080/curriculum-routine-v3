// 커리큘럼을 하루 단위 루틴으로 나누는 계산. 화면과 떨어져 있어 테스트로 바로 확인할 수 있다.
export const MIN_BLOCK = 10;
export const MAX_UNIT = 3000;
const MIN_HORIZON = 60;
const MAX_HORIZON = 365;

const pad = n => String(n).padStart(2,'0');
export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const serviceToday = () => { const d=new Date(); d.setHours(d.getHours()-4); return dateKey(d); };
export const addDays = (s,n) => { const d=new Date(s+'T12:00:00'); d.setDate(d.getDate()+n); return dateKey(d); };
export const dayIndex = s => new Date(s+'T12:00:00').getDay();
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2);
export const clone = value => JSON.parse(JSON.stringify(value));
const daysBetween = (a,b) => Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/86400000);

export function remaining(data,taskId) {
  const task=data.tasks.find(t=>t.id===taskId);
  if(!task)return 0;
  const used=data.slots.filter(s=>s.task===taskId&&s.kind==='study'&&s.status!=='CANCELLED')
    .reduce((sum,s)=>sum+(s.status==='PLANNED'?s.dur:s.actual||0),0);
  return Math.max(0,task.total-used);
}
export function capacity(data,day) {
  if(data.rest[day])return 0;
  if(data.mode==='recovery'||(data.mode==='low'&&day===serviceToday()))return 30;
  return data.settings.days[dayIndex(day)] || ([0,6].includes(dayIndex(day))?data.settings.weekend:data.settings.cap);
}
export function fixedFor(data,day){
  const index=dayIndex(day),prev=dayIndex(addDays(day,-1)),out=[];
  data.fixed.forEach(f=>{
    if(f.days.includes(index))out.push({...f,end:f.end<=f.start?1440:f.end});
    if(f.end<=f.start&&f.days.includes(prev))out.push({...f,start:0});
  });
  return out;
}
export function currentMinute(day) {
  const now=new Date();
  if(day!==serviceToday())return 0;
  return now.getHours()<4?1440:now.getHours()*60+now.getMinutes();
}
// 가장 늦은 목표일까지는 살펴본다. 60일로 고정하면 긴 계획의 뒷부분이 통째로 빠진다.
function horizon(data,begin){
  const last=data.curricula.reduce((m,c)=>c.archived||c.end<m?m:c.end,begin);
  return Math.min(MAX_HORIZON,Math.max(MIN_HORIZON,daysBetween(begin,last)+30));
}
// 한 번에 할 분량. 10분이 안 되는 자투리가 남으면 배치할 수 없으므로 앞 조각에 붙이거나 미리 덜어 둔다.
export function blockSize(left,want,limit=want){
  let size=Math.min(left,want,limit);
  const rest=left-size;
  if(rest>0&&rest<MIN_BLOCK){
    if(left<=limit)size=left;
    else if(size-MIN_BLOCK>=MIN_BLOCK)size-=MIN_BLOCK;
  }
  return size;
}
export function place(data,taskId,duration,from,options={}) {
  const today=serviceToday(),task=data.tasks.find(t=>t.id===taskId);
  if(!task)return null;
  const {left,after,...extra}=options;
  const begin=from<today?today:from;
  let predecessorEnd=after||null;
  if(task.pre&&!extra.kind){
    if(remaining(data,task.pre)>=MIN_BLOCK)return null;
    data.slots.filter(s=>s.task===task.pre&&s.kind==='study'&&s.status!=='CANCELLED'&&s.status!=='MISSED').forEach(s=>{
      if(!predecessorEnd||s.day>predecessorEnd.day||(s.day===predecessorEnd.day&&s.start+s.dur>predecessorEnd.end))
        predecessorEnd={day:s.day,end:s.start+s.dur+data.settings.break};
    });
  }
  const span=horizon(data,begin);
  const byDay=new Map();
  data.slots.forEach(s=>{if(s.status!=='CANCELLED'&&s.status!=='MISSED'){const l=byDay.get(s.day);if(l)l.push(s);else byDay.set(s.day,[s]);}});
  // 오늘은 패스한 단원을 오늘 다시 넣지 않는다
  const passed=!extra.kind&&data.slots.some(s=>s.task===taskId&&s.day===today&&s.status==='CANCELLED'&&s.cancelReason==='USER_PASS');
  for(let offset=0;offset<span;offset++){
    const day=addDays(begin,offset);
    if(passed&&day===today)continue;
    if(predecessorEnd&&day<predecessorEnd.day)continue;
    const cap=capacity(data,day);
    if(cap===0)continue;
    const active=byDay.get(day)||[];
    const load=active.reduce((a,s)=>a+s.dur,0);
    const allowance=cap+(extra.kind==='review'?30:0);
    // 하루 상한이나 공부 가능 시간이 한 번 분량보다 짧으면 그날에 맞게 줄인다.
    const dayLimit=Math.min(allowance,data.settings.end-data.settings.start);
    let size=duration;
    if(size>dayLimit)size=left===undefined?dayLimit:blockSize(left,dayLimit);
    if(left!==undefined&&left-size>0&&left-size<MIN_BLOCK)continue;
    if(size<MIN_BLOCK||load+size>allowance)continue;
    const blocks=[
      ...fixedFor(data,day).map(f=>({start:f.start,end:f.end})),
      ...active.map(s=>({start:s.start-data.settings.break,end:s.start+s.dur+data.settings.break}))
    ].sort((a,b)=>a.start-b.start);
    let start=Math.ceil(Math.max(data.settings.start,currentMinute(day)+5,predecessorEnd&&day===predecessorEnd.day?predecessorEnd.end:0)/5)*5;
    for(const b of blocks){
      if(b.end<=start)continue;
      if(start+size<=b.start)break;
      start=Math.ceil(b.end/5)*5;
    }
    if(start+size<=data.settings.end){
      const slot={id:uid(),task:taskId,day,start,dur:size,kind:'study',status:'PLANNED',actual:0,pinned:false,...extra};
      data.slots.push(slot);
      return slot;
    }
  }
  return null;
}
// 한 조각을 놓는다. 고정 일정 사이 빈틈이 짧아 못 놓으면 더 짧게 나눠 다시 찾는다.
function placeNext(data,task,from,after){
  const left=remaining(data,task.id);
  if(left<MIN_BLOCK)return null;
  const max=Math.max(MIN_BLOCK,data.settings.max);
  const first=blockSize(left,Math.min(task.chunk,max),max);
  const slot=place(data,task.id,first,from,{left,after});
  if(slot)return slot;
  for(const size of [40,30,25,20,15,10]){
    if(size>=first)continue;
    const tried=place(data,task.id,blockSize(left,size),from,{left,after});
    if(tried)return tried;
  }
  return null;
}
export function placeAll(data,taskId,from){
  const task=data.tasks.find(t=>t.id===taskId);
  if(task)while(placeNext(data,task,from));
}
const keepSlot = (data,today) => s => !(s.kind==='study'&&s.status==='PLANNED'&&!s.pinned&&data.session?.slotId!==s.id&&(s.day>today||(s.day===today&&s.start>currentMinute(today))));

// 같은 커리큘럼의 앞 단원이 끝나는 때. 빈틈을 채우다 3단원이 1단원보다 먼저 나오는 일을 막는다.
function earlierEnd(data,queue,index){
  const ids=new Set(queue.slice(0,index).map(t=>t.id));
  let end=null;
  data.slots.forEach(s=>{
    if(!ids.has(s.task)||s.kind!=='study'||s.status!=='PLANNED'||s.pinned)return;
    const at=s.start+s.dur+data.settings.break;
    if(!end||s.day>end.day||(s.day===end.day&&at>end.end))end={day:s.day,end:at};
  });
  return end;
}
// 목표일까지 고르게 나눌 때 쓰는 날들. 밀릴 때를 위해 끝의 며칠(최대 3일)은 비워 둔다.
function paceDays(data,course,today){
  const span=daysBetween(today,course.end)+1,use=Math.max(1,span-Math.min(3,Math.floor(span/7))),out=[];
  for(let i=0;i<Math.min(use,MAX_HORIZON);i++){
    const day=addDays(today,i);
    if(capacity(data,day)>=MIN_BLOCK&&!(i===0&&currentMinute(today)+MIN_BLOCK>=data.settings.end))out.push(day);
  }
  return out;
}
const isFast=(data,curId)=>Array.isArray(data.settings.fast)&&data.settings.fast.includes(curId);
// 지금까지 놓은 분량의 비율만큼 날짜를 앞으로 옮긴다. 절반을 놓았으면 다음 조각은 기간의 절반쯤부터 찾는다.
function pacer(data,course,tasks,today){
  const left=()=>tasks.reduce((a,t)=>a+remaining(data,t.id),0),total=left(),days=isFast(data,course.id)?[]:paceDays(data,course,today);
  return ()=>days.length&&total?days[Math.min(days.length-1,Math.floor((total-left())/total*days.length))]:today;
}
// 새 커리큘럼을 놓는다. 고르게 나누다 목표일을 넘기면 앞에서부터 채운다.
export function placeCourse(data,curId,today=serviceToday()){
  const course=data.curricula.find(c=>c.id===curId),tasks=data.tasks.filter(t=>t.cur===curId&&!t.archived).sort((a,b)=>a.position-b.position);
  if(!course)return;
  const kept=data.slots.slice(),from=pacer(data,course,tasks,today);
  for(let changed=true;changed;)changed=tasks.some(t=>remaining(data,t.id)>=MIN_BLOCK&&placeNext(data,t,from()));
  if(!deadlineReport(data,curId).late)return;
  data.slots=kept;
  tasks.forEach(t=>placeAll(data,t.id,today));
}
// 새 과정이 목표일을 넘기면, 넉넉한 다른 과정이 자리를 비켜 준다. 다른 과정까지 목표일을 넘기게 되면 그대로 둔다.
export function yieldFor(data,curId){
  const before=new Map(data.curricula.map(c=>[c.id,deadlineReport(data,c.id).late]));
  if(!before.get(curId))return false;
  const plan=calculatePlan(data),late=id=>deadlineReport(plan,id).late;
  if(late(curId)>=before.get(curId)||data.curricula.some(c=>c.id!==curId&&late(c.id)>before.get(c.id)))return false;
  data.slots=plan.slots;
  return true;
}
// urgentFirst: 목표일이 가까운 커리큘럼부터 채운다. 아니면 커리큘럼을 번갈아 배치한다. 단원은 늘 앞에서부터 나간다.
function arrange(original,urgentFirst,inOrder,pace){
  const data=clone(original),today=serviceToday();
  data.slots=data.slots.filter(keepSlot(data,today));
  const queues=data.curricula.filter(c=>!c.archived).sort((a,b)=>a.end.localeCompare(b.end))
    .map(c=>{const list=data.tasks.filter(t=>t.cur===c.id&&!t.archived).sort((a,b)=>a.position-b.position);list.from=pace?pacer(data,c,list,today):()=>today;return list;});
  const step=queue=>{
    for(const [i,task] of queue.entries())if(remaining(data,task.id)>=MIN_BLOCK&&placeNext(data,task,queue.from(),inOrder?earlierEnd(data,queue,i):null))return true;
    return false;
  };
  for(let changed=true;changed;){
    changed=false;
    for(const queue of queues){
      if(!step(queue))continue;
      changed=true;
      if(urgentFirst)break;
    }
  }
  return data;
}
export function calculatePlan(original){
  const late=data=>data.curricula.reduce((sum,c)=>sum+deadlineReport(data,c.id).late,0);
  let best=null,least=Infinity;
  // 보기 좋은 순서부터 시도하고, 목표일을 넘길 때만 더 빡빡한 방식을 쓴다.
  for(const [urgentFirst,inOrder,pace] of [[false,true,true],[false,true],[true,true],[true,false]]){
    const plan=arrange(original,urgentFirst,inOrder,pace),amount=late(plan);
    if(amount<least){best=plan;least=amount;}
    if(!amount)break;
  }
  return best;
}
// 한 조각을 [from] 뒤로 미룬다. 같은 과정의 뒤 조각들은 자리만 하나씩 물려받아 순서가 지켜지고, 다른 과정과 다른 날은 그대로 둔다.
// 미룬 조각을 돌려준다. 넣을 자리가 없으면 null이고, 그때 data는 바뀌지 않는다.
export function shiftBack(data,slotId,from){
  const kept=data.slots,slot=kept.find(s=>s.id===slotId),cur=data.tasks.find(t=>t.id===slot.task)?.cur;
  const when=(a,b)=>a.day===b.day?a.start-b.start:a.day<b.day?-1:1;
  const back=()=>{data.slots=kept;return null;};
  data.slots=kept.filter(s=>s!==slot);
  // 자리만 찾는 것이라 앞뒤 단원 순서는 아래에서 따로 맞춘다
  const put=place(data,slot.task,slot.dur,from,{kind:slot.kind==='review'?'review':'shift'});
  if(!put||put.dur!==slot.dur)return back();
  data.slots=data.slots.filter(s=>s!==put);
  const chain=slot.kind==='review'?[]:data.slots.filter(s=>s.kind==='study'&&s.status==='PLANNED'&&!s.pinned&&data.session?.slotId!==s.id&&s.day>=from&&when(s,put)<0&&data.tasks.find(t=>t.id===s.task)?.cur===cur).sort(when);
  const moved=[slot,...chain].map((s,i,all)=>{const to=i+1<all.length?all[i+1]:put;return {...s,day:to.day,start:to.start,room:to.dur};});
  const ids=new Set(chain.map(s=>s.id)),rest=data.slots.filter(s=>!ids.has(s.id));
  // 길이가 다른 조각이 자리를 바꾸면 겹치거나 하루 분량을 넘을 수 있다
  const active=s=>s.status!=='CANCELLED'&&s.status!=='MISSED',gap=data.settings.break;
  const fits=moved.every(m=>{
    if(m.dur<=m.room)return true;
    const others=[...rest.filter(active),...moved].filter(s=>s.day===m.day&&s.id!==m.id);
    return m.start+m.dur<=data.settings.end&&others.reduce((a,s)=>a+s.dur,m.dur)<=capacity(data,m.day)
      &&others.every(s=>m.start+m.dur+gap<=s.start||s.start+s.dur+gap<=m.start)
      &&fixedFor(data,m.day).every(f=>m.start+m.dur<=f.start||f.end<=m.start);
  });
  if(fits){
    data.slots=[...rest,...moved.map(({room,...s})=>s)];
    return data.slots.find(s=>s.id===slotId);
  }
  // 맞지 않으면 이 과정의 뒤 조각만 순서대로 다시 놓는다
  data.slots=rest;
  let after=null;
  for(const s of [slot,...chain]){
    const to=place(data,s.task,s.dur,from,{after,kind:'shift'});
    if(!to||to.dur!==s.dur)return back();
    Object.assign(to,{...s,day:to.day,start:to.start});
    after={day:to.day,end:to.start+to.dur+gap};
  }
  return data.slots.find(s=>s.id===slotId);
}
// 단원 하나를 위(-1)나 아래(1)로 옮긴다. 적은 순서대로 배우던 과정이면 선행도 새 순서로 다시 잇는다.
export function moveTask(data,taskId,by){
  const task=data.tasks.find(t=>t.id===taskId),list=data.tasks.filter(t=>t.cur===task.cur&&!t.archived).sort((a,b)=>a.position-b.position);
  const i=list.indexOf(task),j=i+by;
  if(j<0||j>=list.length)return false;
  const chained=list.length>1&&list.every((t,k)=>t.pre===(k?list[k-1].id:''));
  [task.position,list[j].position]=[list[j].position,task.position];
  [list[i],list[j]]=[list[j],list[i]];
  if(chained)list.forEach((t,k)=>{t.pre=k?list[k-1].id:'';});
  else if(list.some((t,k)=>list.findIndex(x=>x.id===t.pre)>k))throw new Error('먼저 끝낼 학습으로 정한 단원보다 앞으로는 옮길 수 없어요.');
  return true;
}
// 목표일 안에 못 끝내는 분량. late = 목표일 뒤로 밀린 분 + 아예 자리를 못 찾은 분
export function deadlineReport(data,curId){
  const course=data.curricula.find(c=>c.id===curId);
  const empty={late:0,after:0,unplaced:0,extraPerDay:0};
  if(!course||course.archived)return empty;
  const tasks=data.tasks.filter(t=>t.cur===curId&&!t.archived),ids=new Set(tasks.map(t=>t.id));
  const after=data.slots.filter(s=>ids.has(s.task)&&s.kind==='study'&&s.status==='PLANNED'&&s.day>course.end).reduce((a,s)=>a+s.dur,0);
  const unplaced=tasks.reduce((a,t)=>a+remaining(data,t.id),0),late=after+unplaced;
  const daysLeft=Math.max(1,daysBetween(serviceToday(),course.end)+1);
  return {late,after,unplaced,extraPerDay:Math.ceil(late/daysLeft/5)*5};
}
// "1장 함수 90분" 처럼 줄마다 적은 단원을 읽는다. 시간이 없으면 기본 시간을 쓴다.
export function parseUnits(text,fallback){
  return String(text||'').split(/\r?\n/).map(line=>line.replace(/^\s*(?:[-*•·]|\d+[.)](?=\s))\s*/,'').trim()).filter(Boolean).map(line=>{
    const m=line.match(/^(.*?)[\s,|:(]+(?:(\d+(?:\.\d+)?)\s*시간)?\s*(?:(\d+)\s*분)?\s*\)?$/);
    const said=!!(m&&(m[2]||m[3])),total=said?Math.round((+(m[2]||0)*60+ +(m[3]||0))/5)*5:0;
    const title=(total?m[1]:line).trim().slice(0,60);
    // 적은 시간을 말없이 바꾸지 않는다. 너무 크거나 0이면 화면에서 알려 준다.
    const wrong=said&&(total>MAX_UNIT||!total);
    return {title:wrong?m[1].trim().slice(0,60)||title:title,total:Math.min(MAX_UNIT,Math.max(MIN_BLOCK,total||fallback)),...(wrong?{wrong:total>MAX_UNIT?'over':'zero'}:{})};
  }).filter(u=>u.title);
}
// 한 단원을 여러 번에 나눠 할 때 몇 번째인지. 한 번뿐이면 빈 글자.
export function partOf(data,slot){
  if(!slot||slot.kind!=='study')return '';
  const all=data.slots.filter(s=>s.task===slot.task&&s.kind==='study'&&s.status!=='CANCELLED'&&s.status!=='MISSED').sort((a,b)=>a.day===b.day?a.start-b.start:a.day<b.day?-1:1);
  const i=all.findIndex(s=>s.id===slot.id);
  return i<0||all.length<2?'':`${i+1}/${all.length}`;
}
// 꾸준히 이어 온 날 수. 배치된 학습이 없던 날과 공식 휴식일은 끊긴 것으로 치지 않는다.
export function streak(data,today){
  const done=new Set(),had=new Set();
  data.slots.forEach(s=>{if(s.status==='CANCELLED')return;had.add(s.day);if((s.actual||0)>0)done.add(s.day);});
  if(!done.size)return 0;
  const first=[...done].sort()[0];
  let run=0;
  for(let day=today;day>=first;day=addDays(day,-1)){
    if(done.has(day))run++;
    else if(day!==today&&had.has(day)&&!data.rest[day])break;
  }
  return run;
}
// 타이머로 집중한 시간을 날짜별로 더한다. 설정과 함께 저장되어 서버 표를 바꾸지 않아도 된다.
const FOCUS_DAYS=90;
export function addFocus(data,ms,day=serviceToday()){
  const minutes=Math.min(720,Math.round(ms/60000));
  if(minutes<1)return;
  const old=data.settings.focus||{},next={...old,[day]:(Number.isFinite(old[day])?old[day]:0)+minutes};
  data.settings.focus=Object.fromEntries(Object.entries(next).sort().slice(-FOCUS_DAYS));
}
export const focusOn=(data,day)=>{const n=data.settings.focus?.[day];return Number.isFinite(n)?n:0;};
