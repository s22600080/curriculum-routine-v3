// 강의의 챕터·재생목록을 "제목 30분" 단원 목록으로 바꾼다.
export const hasLink = text => /(youtube\.com|youtu\.be)\//i.test(String(text||''));
const clock = s => s.split(':').reduce((a,n)=>a*60+Number(n),0);
const LINE = /^\s*[([]?((?:\d{1,2}:)?\d{1,3}:\d{2})[)\]]?\s*[-–—|.]?\s*(.*)$/;
export function chapters(text){
  const out=[];
  String(text||'').split(/\r?\n/).forEach(line=>{const m=line.match(LINE);if(m&&m[2].trim())out.push({start:clock(m[1]),title:m[2].trim()});});
  // 0:00에서 시작해 시간이 늘어나는 목록만 챕터로 본다.
  return out.length>1&&out[0].start===0&&out.every((c,i)=>!i||c.start>out[i-1].start)?out:[];
}
const round = seconds => Math.max(10,Math.round(seconds/300)*5);
// 20분이 안 되는 조각은 이어지는 것과 묶는다.
function group(items){
  const out=[];let hold=null;
  items.forEach(x=>{
    hold=hold?{title:hold.title,seconds:hold.seconds+x.seconds,count:hold.count+1}:{...x,count:1};
    if(hold.seconds>=1200){out.push(hold);hold=null;}
  });
  if(hold){const last=out[out.length-1];if(last){last.seconds+=hold.seconds;last.count+=hold.count;}else out.push(hold);}
  return out.map(u=>`${u.title.slice(0,48)}${u.count>1?` 외 ${u.count-1}개`:''} ${round(u.seconds)}분`);
}
export function fromChapters(list,total){
  const gaps=list.slice(1).map((c,i)=>c.start-list[i].start).sort((a,b)=>a-b);
  const tail=total?total-list[list.length-1].start:gaps[Math.floor(gaps.length/2)];
  return group(list.map((c,i)=>({title:c.title,seconds:Math.max(60,i+1<list.length?list[i+1].start-c.start:tail)})));
}
export function unitLines(info){
  if(info.kind==='list')return group(info.videos);
  const found=chapters(info.description);
  if(found.length)return fromChapters(found,info.seconds);
  return [`${info.title.slice(0,56)} ${round(info.seconds)}분`];
}

// AI가 만든 단계별 계획을 "제목 30분" 단원 목록으로 바꾼다.
export function planLines(plan){
  return plan.stages.flatMap((s,i)=>s.items.map(x=>`${i+1}단계 ${x.kind} · ${x.title} ${x.minutes}분`));
}
// 목표일까지 하루 평균 몇 분이 필요한지와 단계별 목표.
export function planSummary(plan,days,available){
  const total=plan.stages.reduce((a,s)=>a+s.items.reduce((b,x)=>b+x.minutes,0),0);
  const goals=plan.stages.map((s,i)=>`${i+1}단계: ${s.goal}`).join('\n');
  const head=`${days}일 동안 모두 ${total}분, 하루 평균 ${Math.ceil(total/days)}분이에요.`;
  return head+(total>available?` 지금 정한 시간보다 ${total-available}분 많아요. 목표일을 미루거나 하루 시간을 늘려 주세요.`:'')+'\n'+goals;
}
