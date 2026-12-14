const {JSDOM}=require("jsdom");
const base="http://127.0.0.1:8765/";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function open(){
  let html=await (await fetch(base)).text();
  html=html.replace(/<script src="https:[^>]*><\/script>/g,"").replace(/<link[^>]*googleapis[^>]*>/g,"");
  const dom=new JSDOM(html,{runScripts:"dangerously",pretendToBeVisual:true,url:base,beforeParse(w){w.fetch=(u,o)=>fetch(new URL(u,base),o);}});
  const w=dom.window;
  w.addEventListener("error",e=>console.log("PAGE ERROR:",e.message));
  await sleep(1200); return w;
}
const tok=async()=>/mc-session" content="([^"]+)/.exec(await (await fetch(base)).text())[1];
const api=async(p,o={})=>{const r=await fetch(base+"api/"+p,{...o,headers:{"X-Session":await tok(),"Content-Type":"application/json"}});return [r.status,await r.json()]};
const ok=(n,c)=>console.log(c?"PASS":"FAIL",n);
(async()=>{
  const a=await open();
  ok("서버 연결 감지", a.eval("RT.server===true"));
  a.eval(`S.slots.push({id:"e1",day:todayKey(),seg:"x",type:"STUDY",min:30,status:"DONE",act:28,lock:false,manualTime:false,df:"NORMAL",src:"DEFAULT",edits:[]});S.slots.push({id:"e2",day:todayKey(),seg:"x",type:"STUDY",min:20,status:"PLANNED",act:null,lock:false,manualTime:false,df:"NORMAL",src:"DEFAULT",edits:[]});persist();`);
  await sleep(1500);
  let [s,j]=await api("state"); ok("서버에 저장됨 (slots "+j.state.slots.length+")", s==200&&j.state.slots.some(x=>x.id==="e1"));
  const b=await open(); // 새 브라우저(빈 localStorage) = 다른 기기
  ok("다른 브라우저에서 같은 데이터", b.eval(`S.slots.some(x=>x.id==="e1"&&x.status==="DONE")`));
  // 탭 A, B 충돌
  b.eval(`S.notes.t="B에서 수정";persist();`); await sleep(1500);
  a.eval(`S.notes.t="A에서 수정";persist();`); await sleep(1500);
  [s,j]=await api("state"); ok("충돌 시 먼저 저장한 B 유지: "+j.state.notes.t, j.state.notes.t==="B에서 수정");
  ok("A는 서버 동기화 중단 표시: "+a.eval("S.syncMsg"), /충돌/.test(a.eval("S.syncMsg")));
  // 초기화 -> 서버 reset, 완료 기록 보존
  b.eval(`resetCount=2; document.getElementById("set-reset") && 0;`);
  b.eval(`var _w=RT.server;RT.server=false;S=freshState();persist();RT.server=_w;serverReplace("reset");`); await sleep(1000);
  [s,j]=await api("state"); ok("reset 후 서버 slots 0", j.state.slots.length===0);
  [s,j]=await api("completions"); ok("완료 기록 보존", j.some(x=>x.slot_id==="e1"));
  const c=await open(); ok("reset 이후 재접속 빈 상태", c.eval("S.slots.length")===0);
  [s,j]=await api("snapshots"); ok("스냅샷 이력 "+j.length+"개", j.length>=3);
  // file:// 유사(서버 없음) 폴백
  const d=new JSDOM((await (await fetch(base)).text()).replace(/<meta name="mc-session"[^>]*>/,"").replace(/<script src="https:[^>]*><\/script>/g,"").replace(/<link[^>]*googleapis[^>]*>/g,""),{runScripts:"dangerously",pretendToBeVisual:true,url:base,beforeParse(w){w.fetch=(u,o)=>fetch(new URL(u,base),o);}}).window;
  await sleep(1000); ok("토큰 없으면 로컬 모드 폴백", !d.eval("!!RT.server")); 
  process.exit(0);
})();
