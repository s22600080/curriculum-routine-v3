const {JSDOM}=require("jsdom");
const base="http://127.0.0.1:8766/";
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
  ok("서버 경유 AI 감지", a.eval("RT.ai===true&&RT.aiSrv===true"));
  ok("안내문에 전송 고지: "+a.eval("RT.reason"), /Anthropic/.test(a.eval("RT.reason")));
  const r=await a.eval("aiJson('테스트')"); ok("aiJson 결과", r&&r.items&&r.items[0].ans===1);
  process.exit(0);
})();
