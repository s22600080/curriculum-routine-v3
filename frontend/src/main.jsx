import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Layers, Calendar, Grid, Settings, BarChart2, ChevronRight, ChevronDown,
  ArrowRight, Plus, Search, Bell, Menu, X, Check, Clock, Play, Pause,
  RefreshCw, Download, Upload, Lock, Unlock, MoreHorizontal, Sparkles,
  CheckCircle, Info, ExternalLink, Target, Zap, Heart, Trash2, Folder,
  AlertCircle, Sun, Moon, User, Minus, List, Edit, Timer,
} from 'lucide-react';
import { currentSubscription, disablePush, enablePush, pushSupported } from './push.js';
import { addDays, addFocus, blockSize, calculatePlan, capacity, clone, currentMinute, dateKey, dayIndex, deadlineReport, fixedFor, focusOn, moveTask, yieldFor, parseUnits, partOf, place, placeAll, placeCourse, remaining, serviceToday, shiftBack, streak, uid } from './planner.js';
import { chapters, fromChapters, hasLink, planLines, planSummary, unitLines } from './youtube.js';
import { FocusScreen } from './focus.jsx';
import { native, nativeSnapshot, saveText } from './native.js';
import { TodayView } from './today.jsx';
import { PlannerAccent } from './craft.jsx';
import './styles.css';




    


    const STORE = 'curriculum-routine-react-v21';
    const TOKEN = 'curriculum-routine-token';
    const GEMINI_KEY = 'curriculum-routine-gemini-key';
    const BASE_KEY = 'curriculum-routine-base';
    const CONFLICT_KEY = 'curriculum-routine-conflict-backup';
    const CORRUPT_KEY = 'curriculum-routine-corrupt-backup';
    const USER_KEY = 'curriculum-routine-user';
    const EXPIRED_PREFIX = 'curriculum-routine-expired:';
    const LOCAL_KEYS = [TOKEN, STORE, BASE_KEY, CONFLICT_KEY, CORRUPT_KEY, USER_KEY, GEMINI_KEY];
    const authHeaders = () => { const t = localStorage.getItem(TOKEN); return t ? { Authorization: 'Bearer ' + t } : {}; };
    const DAY_NAMES = ['일','월','화','수','목','금','토'];
    const nf = n => new Intl.NumberFormat('ko-KR').format(n);
    const pad = n => String(n).padStart(2,'0');
    const weekStart = s => addDays(s,-((new Date(s+'T12:00:00').getDay()+6)%7));
    const shortDate = s => new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric'}).format(new Date(s+'T12:00:00'));
    const hm = n => `${pad(Math.floor(n/60))}:${pad(n%60)}`;
    const LAST_DAY = '2099-12-31'; // 연도 칸에 다섯 자리 이상이 들어가지 않게 한다
    const minutes = s => { const [h,m]=s.split(':').map(Number); return h*60+m; };
    const COLORS = [
      {color:'#3b5bdb',bg:'#edf0ff',text:'#2943ac'},
      {color:'#0b7285',bg:'#e3fafc',text:'#075865'},
      {color:'#f59f00',bg:'#fff3bf',text:'#805000'},
      {color:'#5c7c10',bg:'#edf8cd',text:'#3d5708'}
    ];
    const STATUS = {PLANNED:'예정',DONE:'완료',PARTIAL:'일부 완료',MISSED:'미실행',CANCELLED:'취소'};
    const NAV = [
      {id:'today',label:'오늘',icon:CheckCircle},
      {id:'cal',label:'주간 시간표',short:'시간표',icon:Calendar},
      {id:'board',label:'요일 보드',short:'보드',icon:Grid},
      {id:'plan',label:'계획·설정',short:'계획',icon:Folder},
      {id:'stats',label:'학습 현황',short:'현황',icon:BarChart2}
    ];
    const ABOUT_VIEW = {
      cal:'한 주를 시간 순서로 보고, 일정을 옮겨요.',
      board:'요일마다 할 일이 몇 개인지 한눈에 봐요.',
      plan:'과목과 단원, 공부할 시간을 정해요.',
      stats:'얼마나 했는지 숫자로 봐요.'
    };
    const POLICIES = [
      ['휴식 모으기','학습 100% 완료 시 10분 적립. 커리큘럼별·사용자 전체 상한은 각각 240분입니다.'],
      ['회복 모드','연속 미완료 2일에 제안, 3일에는 기본 선택합니다. 거절 후 7일 동안 재제안하지 않습니다.'],
      ['장기 미접속','14일 후 복귀 시 밀린 일정을 먼저 정리하고 하루 30분 회복 모드를 제안합니다.'],
      ['쉬운 복습 졸업','최초 학습이 쉬움이면 5일 후 10분 복습. 복습도 완료 후 쉬움을 선택하면 숙련 처리합니다.'],
      ['복습 상한','복습은 일일 상한에 포함되며 복습에 한해 추가 30분을 허용합니다.'],
      ['휴식으로 메우기','서비스 날짜 기준 최근 7일 이내 미실행·일부 완료 기록에 30분을 사용합니다.'],
      ['공식 휴식일','해당 날짜의 상한에 따라 60·90·120분을 사용하며 예정 분량은 다시 배치합니다.'],
      ['하루 마감','04:00에 지난 일정을 정리 대상으로 봅니다. 자동 미실행 확정은 별도 사용자 설정이 필요합니다.'],
      ['활성 세션','사용자당 실행 중 또는 일시정지 상태의 세션은 하나만 허용합니다.'],
      ['세션 방치','예정 시간의 3배 경과 시 확인하며 추가 3시간이 지나면 세션만 종료합니다. 결과는 자동 확정하지 않습니다.'],
      ['변경안 유효기간','변경안은 24시간 유효합니다. 기준 일정이 변경되면 다시 계산해야 합니다.'],
      ['되돌리기','방금 한 작업 하나를 되돌릴 수 있습니다. 완료 기록은 지워지지 않습니다.'],
      ['수동 자료','직접 등록한 자료는 제약 위반 경고 후 명시적 승인 시 허용하고 자동 배치는 차단합니다.'],
      ['오프라인','인터넷이 끊겨도 계속 쓸 수 있고, 다시 연결되면 저장합니다.'],
      ['자료 실행','자료는 외부 브라우저 또는 앱으로 엽니다. 타이머만으로 학습을 완료하지 않습니다.'],
      ['저장하는 곳','학습 기록은 계정에 저장하고, 이 기기에는 인터넷이 끊겼을 때 쓸 사본만 잠시 둡니다.']
    ];

    function createInitial() {
      return {
        schema:21,revision:1,curricula:[],tasks:[],slots:[],save:0,mode:'normal',recovery:0,
        settings:{cap:120,weekend:90,start:540,end:1320,break:10,max:50,days:[0,0,0,0,0,0,0]},
        fixed:[],rest:{},session:null,closed:[],ledger:[]
      };
    }
    // 로그인 없이 둘러볼 때 보여 주는 보기 계획. 어디에도 저장하지 않는다.
    function createSample(today) {
      const d=createInitial();
      const add=(id,name,color,days,titles)=>{
        d.curricula.push({id,name,...color,end:addDays(today,days)});
        titles.forEach((title,i)=>d.tasks.push({id:id+i,cur:id,title,total:90,chunk:30,position:d.tasks.length,pre:i?id+(i-1):'',url:''}));
        placeCourse(d,id,today);
      };
      add('s-math','수학 중간고사',COLORS[0],14,['다항식의 연산','나머지정리','인수분해','복소수']);
      add('s-eng','영어 단어',COLORS[1],10,['Day 1~5','Day 6~10','Day 11~15']);
      return d;
    }
    const isObj = v => !!v && typeof v==='object' && !Array.isArray(v);
    const isStr = v => typeof v==='string';
    const isNum = Number.isFinite;
    const isDay = v => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v+'T12:00:00'));
    const listOf = (v,test) => Array.isArray(v) && v.every(x=>isObj(x)&&test(x));
    // 화면이 읽는 모든 값을 확인한다. 하나라도 어긋나면 그리다가 흰 화면이 될 수 있다.
    const validData = d => {
      if(!isObj(d)||d.schema!==21||!isNum(d.revision)||!isNum(d.save)||d.save<0||d.save>240)return false;
      const s=d.settings;
      if(!isObj(s)||!Array.isArray(s.days)||s.days.length!==7||!s.days.every(isNum))return false;
      if(![s.cap,s.weekend,s.start,s.end,s.break,s.max].every(isNum))return false;
      if(s.start>=s.end||s.cap<30||s.max<10)return false;
      if(!isObj(d.rest)||!Object.entries(d.rest).every(([day,cost])=>isDay(day)&&isNum(cost)))return false;
      if(!Array.isArray(d.closed)||!d.closed.every(isStr))return false;
      if(!listOf(d.curricula,c=>isStr(c.id)&&isStr(c.name)&&isDay(c.end)))return false;
      if(!listOf(d.tasks,t=>isStr(t.id)&&isStr(t.title)&&d.curricula.some(c=>c.id===t.cur)&&isNum(t.total)&&t.total>=10&&isNum(t.chunk)&&t.chunk>=10&&(!t.url||(isStr(t.url)&&/^https:/i.test(t.url)))))return false;
      if(!listOf(d.slots,x=>isStr(x.id)&&d.tasks.some(t=>t.id===x.task)&&Object.hasOwn(STATUS,x.status)&&isNum(x.start)&&isNum(x.dur)&&x.dur>0&&isDay(x.day)))return false;
      if(!listOf(d.fixed,f=>isStr(f.id)&&isStr(f.title)&&Array.isArray(f.days)&&f.days.every(n=>Number.isInteger(n)&&n>=0&&n<=6)&&isNum(f.start)&&isNum(f.end)))return false;
      if(!listOf(d.ledger,l=>isStr(l.id)&&isStr(l.label)&&isNum(l.amount)&&isDay(l.day)))return false;
      const run=d.session;
      return run==null||(isObj(run)&&isStr(run.slotId)&&isNum(run.elapsed)&&isNum(run.started));
    };

    const sessionMs = (session,now=Date.now()) => session ? Math.max(0,session.elapsed+(session.running?now-session.started:0)) : 0;
    const clockText = ms => `${pad(Math.floor(ms/60000))}:${pad(Math.floor(ms/1000)%60)}`;
    function Elapsed({session,children}){
      const [now,setNow]=useState(Date.now());
      useEffect(()=>{
        setNow(Date.now());
        if(!session.running)return;
        const timer=setInterval(()=>setNow(Date.now()),500);
        return ()=>clearInterval(timer);
      },[session.running,session.started]);
      return children(sessionMs(session,now));
    }
    // App 안에서 정의한 화면 조각의 정체성을 고정한다. 매번 새 컴포넌트로 취급되면 입력 중인 값이 지워진다.
    function useStable(render){
      const latestRender=useRef(render);
      latestRender.current=render;
      const [Component]=useState(()=>props=>latestRender.current(props));
      return Component;
    }
    function Button({children,primary=false,className='',icon:Icon,...props}) {
      return <button type="button" className={`studio-button inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium active:scale-[.98] ${primary?'bg-brand text-white hover:bg-[#4338ca]':'border border-line bg-white hover:bg-paper text-ink'} ${className}`} {...props}>
        {Icon&&<Icon className="h-4 w-4 shrink-0" aria-hidden="true"/>}{children}
      </button>;
    }
    function IconButton({icon:Icon,label,className='',...props}){
      return <button type="button" aria-label={label} title={label} className={`studio-icon-button p-2 rounded-lg text-muted hover:bg-paper hover:text-brand ${className}`} {...props}><Icon className="w-[18px] h-[18px]" aria-hidden="true"/></button>;
    }
    function Field({label,id,children,hint}){
      return <div className="space-y-1.5"><label htmlFor={id} className="block text-[13px] font-medium">{label}</label>{children}{hint&&<p className="text-xs text-muted leading-relaxed">{hint}</p>}</div>;
    }
    const inputClass='studio-input w-full rounded-lg border border-[#dedce6] bg-white px-3 py-2.5 text-sm text-ink';
    function Modal({title,description,onClose,children,wide=false}){
      const ref=useRef(null);
      useEffect(()=>{
        const previous=document.activeElement,overflow=document.body.style.overflow;
        document.body.style.overflow='hidden';
        const timer=setTimeout(()=>ref.current?.querySelector('input,select,button')?.focus(),20);
        const handler=e=>{
          if(e.key==='Escape')onClose();
          if(e.key==='Tab'){
            const elements=[...ref.current.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')];
            const first=elements[0],last=elements[elements.length-1];
            if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
            if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
          }
        };
        window.addEventListener('keydown',handler);
        return ()=>{clearTimeout(timer);document.body.style.overflow=overflow;window.removeEventListener('keydown',handler);previous?.focus();};
      },[]);
      return <div className="fixed inset-0 z-50 flex items-center justify-center studio-overlay bg-[#172033]/40 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
        <section ref={ref} role="dialog" aria-modal="true" aria-labelledby="dialog-title" className={`modal-in w-full ${wide?'max-w-2xl':'max-w-md'} max-h-[90dvh] overflow-y-auto scrollbar rounded-2xl bg-white shadow-xl`}>
          <div className="flex items-start justify-between gap-4 border-b border-line p-5">
            <div><h2 id="dialog-title" className="text-lg font-semibold">{title}</h2>{description&&<p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>}</div>
            <IconButton icon={X} label="닫기" onClick={onClose}/>
          </div>
          <div className="p-5">{children}</div>
        </section>
      </div>;
    }

    function RecoveryCode({code}){
      const [msg,setMsg]=useState('');
      async function copy(){try{await navigator.clipboard.writeText(code);setMsg('복사했어요. 안전한 곳에 붙여 넣어 두세요.');}catch(e){setMsg('복사하지 못했어요. 코드를 길게 눌러 고르거나 적어 두세요.');}}
      return <div className="space-y-2">
        <p aria-label="복구 코드" className="select-all rounded-lg border border-line bg-paper p-3 text-center font-mono text-base font-semibold tracking-wide text-ink">{code}</p>
        <Button className="w-full" onClick={copy}>코드 복사하기</Button>
        {msg&&<p role="status" className="text-xs text-muted">{msg}</p>}
      </div>;
    }

    function AuthScreen({onAuthed,note,start='login',onTry}){
      const [mode,setMode]=useState(start);
      const [username,setUsername]=useState('');
      const [password,setPassword]=useState('');
      const [code,setCode]=useState('');
      const [made,setMade]=useState(null); // 가입하거나 되찾은 뒤 보여 줄 새 복구 코드
      const [error,setError]=useState('');
      const [busy,setBusy]=useState(false);
      const go=next=>{setMode(next);setError('');setPassword('');};
      async function submit(e){
        e.preventDefault();setError('');setBusy(true);
        try{
          const [url,body0]=mode==='recover'?['/api/v1/auth/recover',{code,new_password:password}]:['/api/v1/auth/'+(mode==='login'?'login':'register'),{password}];
          const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username.trim(),...body0})});
          const body=await r.json().catch(()=>({}));
          if(!r.ok){setError(typeof body.message==='string'?body.message:'요청을 처리하지 못했어요.');return;}
          if(body.recovery_code){setMade(body);return;}
          onAuthed(body.token,username.trim().toLowerCase());
        }catch(err){setError('서버에 연결하지 못했어요. 연결 상태를 확인해 주세요.');}
        finally{setBusy(false);}
      }
      if(made)return <div className="min-h-screen grid place-items-center bg-paper p-4">
        <section className="w-full max-w-sm rounded-2xl bg-white border border-line shadow-panel p-6 space-y-4">
          <h1 className="text-xl font-semibold">{mode==='recover'?'비밀번호를 바꿨어요':'가입했어요'}</h1>
          <p className="text-sm leading-6">{mode==='recover'?'쓴 코드는 이제 쓸 수 없어요. 새 복구 코드를 적어 두세요.':'비밀번호를 잊었을 때 쓰는 복구 코드예요. 지금 적어 두세요.'} <strong>이 화면에서만 보여요.</strong></p>
          <RecoveryCode code={made.recovery_code}/>
          <button type="button" className="w-full rounded-lg bg-brand text-white py-3 text-sm font-semibold" onClick={()=>onAuthed(made.token,username.trim().toLowerCase())}>적어 뒀어요. 시작하기</button>
        </section>
      </div>;
      return <div className="auth-studio">
        <aside className="auth-story" aria-label="나의 학습 공간 소개">
          <div className="auth-wordmark"><span className="studio-icon-box"><Layers className="h-5 w-5" aria-hidden="true"/></span><span>커리큘럼 루틴 <small>ACADEMIC PLANNER / 02</small></span></div>
          <div className="auth-story-content"><PlannerAccent className="auth-art"/><p className="studio-eyebrow">SMALL STEPS. SOLID ROUTINES.</p><h2>계획은 가볍게.<br/>집중은 깊게.</h2><p className="auth-story-copy">배우고 싶은 것들을, 오늘 할 수 있는 만큼.<br/>나의 속도로 쌓아 가는 매일의 학습 공간.</p>
            <div className="auth-preview" aria-hidden="true"><div className="flex items-center justify-between text-xs text-muted"><span>나의 루틴</span><span>하나씩, 차근차근</span></div><div className="auth-preview-row"><span className="auth-preview-check"><Check className="h-3 w-3"/></span><span>계획을 작은 학습으로 나누기</span><span className="studio-status status-done">완료</span></div><div className="auth-preview-row"><span className="auth-preview-active"><Play className="h-3 w-3"/></span><span>지금 할 학습에 집중하기</span><span className="text-xs text-brand">30 min</span></div><div className="auth-preview-line"><span/></div><p className="mt-4 text-[11px] text-muted">작은 실천이 모여, 단단한 실력이 돼요.</p></div>
          </div>
          <div className="auth-story-footer"><span><Calendar className="h-4 w-4" aria-hidden="true"/>나에게 맞는 시간표</span><span><Timer className="h-4 w-4" aria-hidden="true"/>온전한 집중</span><span><BarChart2 className="h-4 w-4" aria-hidden="true"/>쌓이는 기록</span></div>
        </aside>
        <div className="auth-form-wrap"><form onSubmit={submit} className="auth-form w-full space-y-4">
          <span className="studio-icon-box mb-6"><Layers className="h-5 w-5" aria-hidden="true"/></span>
          <p className="studio-eyebrow">YOUR FOCUS DESK / 02</p>
          <h1 className="text-2xl font-semibold tracking-tight">커리큘럼 루틴</h1>
          <p className="text-xs text-muted leading-5">{mode==='login'?'로그인하면 어느 기기에서든 같은 학습 계획을 볼 수 있어요.':mode==='recover'?'가입할 때 받은 복구 코드로 새 비밀번호를 정해요. 다른 기기에서는 모두 로그아웃돼요.':'새 계정을 만들고 학습 계획을 시작하세요.'}</p>
          {note&&<p role="status" className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs leading-5 text-amber-900">{note}</p>}
          {location.protocol==='file:'&&<p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs leading-5 text-amber-900">파일을 직접 열면 서버에 연결할 수 없어 로그인할 수 없어요. <a className="underline" href="https://curriculum-routine-v3.vercel.app/">배포 주소</a>에서 열어 주세요.</p>}
          <label className="grid gap-1 text-xs text-muted">아이디 (영문 소문자·숫자·_, 2~20자)<input className="rounded-lg border border-line px-3 py-2 text-sm text-ink" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required minLength={2} maxLength={20}/></label>
          {mode==='recover'&&<label className="grid gap-1 text-xs text-muted">복구 코드 (20글자)<input className="rounded-lg border border-line px-3 py-2 text-sm text-ink font-mono uppercase" value={code} onChange={e=>setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} required maxLength={60}/></label>}
          <label className="grid gap-1 text-xs text-muted">{mode==='recover'?'새 비밀번호':'비밀번호'} (8자 이상)<input type="password" className="rounded-lg border border-line px-3 py-2 text-sm text-ink" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='login'?'current-password':'new-password'} required minLength={8}/></label>
          {mode==='register'&&<label className="flex min-h-11 items-center gap-2 text-xs text-ink"><input type="checkbox" required className="h-5 w-5"/>만 14세 이상이고 이용약관과 개인정보 처리방침에 동의해요</label>}
          {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand text-white py-3 text-sm font-semibold">{mode==='login'?'로그인':mode==='recover'?'비밀번호 바꾸기':'가입하고 시작하기'}</button>
          <button type="button" className="w-full text-xs text-brand hover:underline" onClick={()=>go(mode==='login'?'register':'login')}>{mode==='login'?'계정이 없나요? 가입하기':mode==='recover'?'로그인으로 돌아가기':'이미 계정이 있나요? 로그인'}</button>
          {mode==='login'&&<button type="button" className="w-full text-xs text-brand hover:underline" onClick={()=>go('recover')}>비밀번호를 잊었나요?</button>}
          {onTry&&mode==='login'&&<button type="button" className="w-full rounded-lg border border-line py-3 text-sm font-semibold text-ink hover:bg-paper" onClick={onTry}>로그인 없이 둘러보기</button>}
          <p className="flex justify-center gap-4 text-[11px] text-muted"><a href="/terms.html" className="hover:underline">이용약관</a><a href="/privacy.html" className="hover:underline">개인정보 처리방침</a></p>
        </form><p className="auth-form-footnote"><Lock className="h-3.5 w-3.5" aria-hidden="true"/>계획부터 기록까지, 나만의 공간에서.</p></div>
      </div>;
    }

    function SecurityPanel({onLogoutAll}){
      const [sessions,setSessions]=useState(null);
      const [msg,setMsg]=useState('');
      const [cur,setCur]=useState('');
      const [next,setNext]=useState('');
      async function load(){
        try{const r=await fetch('/api/v1/auth/sessions',{headers:authHeaders()});if(r.ok){const b=await r.json();setSessions(b.sessions);}}catch(e){}
      }
      useEffect(()=>{load();},[]);
      async function revoke(id){
        const r=await fetch('/api/v1/auth/sessions/'+encodeURIComponent(id),{method:'DELETE',headers:authHeaders()});
        if(r.ok)load();else setMsg('로그아웃하지 못했어요.');
      }
      async function changePassword(e){
        e.preventDefault();setMsg('');
        const r=await fetch('/api/v1/auth/password',{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({current_password:cur,new_password:next})});
        const b=await r.json().catch(()=>({}));
        if(r.ok){setMsg('비밀번호를 바꿨어요. 다른 기기의 로그인은 모두 종료됐어요.');setCur('');setNext('');load();}
        else setMsg(typeof b.message==='string'?b.message:'변경하지 못했어요.');
      }
      const [codeAt,setCodeAt]=useState(undefined);
      const [codePw,setCodePw]=useState('');
      const [newCode,setNewCode]=useState('');
      const [codeMsg,setCodeMsg]=useState('');
      useEffect(()=>{fetch('/api/v1/auth/recovery-code',{headers:authHeaders()}).then(r=>r.ok?r.json():null).then(b=>{if(b)setCodeAt(b.created_at);}).catch(()=>{});},[]);
      async function makeCode(e){
        e.preventDefault();setCodeMsg('');
        try{
          const r=await fetch('/api/v1/auth/recovery-code',{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({password:codePw})});
          const b=await r.json().catch(()=>({}));
          if(r.ok){setNewCode(b.recovery_code);setCodePw('');setCodeAt(new Date().toISOString());}
          else setCodeMsg(typeof b.message==='string'?b.message:'코드를 만들지 못했어요.');
        }catch(err){setCodeMsg('서버에 연결하지 못했어요. 연결 상태를 확인해 주세요.');}
      }
      return <div className="space-y-6">
        <section>
          <h3 className="text-xs font-semibold mb-2">복구 코드</h3>
          <p className="text-xs text-muted leading-5 mb-2">{codeAt===null?'아직 복구 코드가 없어요. 지금 만들어 두지 않으면 비밀번호를 잊었을 때 계정을 되찾을 수 없어요.':codeAt?`${new Date(codeAt).toLocaleDateString('ko-KR')}에 만든 코드가 있어요. 새로 만들면 전 코드는 쓸 수 없어요.`:'비밀번호를 잊었을 때 쓰는 코드예요.'}</p>
          {newCode?<><RecoveryCode code={newCode}/><p className="text-xs text-muted leading-5 mt-2">지금만 보여요. 적어 두세요.</p></>:<form onSubmit={makeCode} className="space-y-2">
            <input type="password" aria-label="복구 코드를 만들 비밀번호 확인" placeholder="비밀번호 확인" value={codePw} onChange={e=>setCodePw(e.target.value)} autoComplete="current-password" required className="w-full border border-line rounded-lg px-3 py-2 text-sm text-ink"/>
            <Button type="submit" className="w-full">새 복구 코드 만들기</Button>
            {codeMsg&&<p role="alert" className="text-xs text-red-700">{codeMsg}</p>}
          </form>}
        </section>
        <section>
          <h3 className="text-xs font-semibold mb-2">로그인된 기기</h3>
          {sessions===null?<p className="text-xs text-muted">불러오는 중…</p>:<ul className="divide-y divide-line">{sessions.map(s=><li key={s.id} className="py-2 flex justify-between items-center text-xs"><span>{s.device}{s.current?' (이 기기)':''}<span className="block text-[10px] text-muted">{new Date(s.created_at).toLocaleString('ko-KR')} 로그인</span></span>{!s.current&&<button type="button" className="text-red-700 hover:underline" onClick={()=>revoke(s.id)}>로그아웃</button>}</li>)}</ul>}
          <Button className="w-full mt-3" onClick={onLogoutAll}>모든 기기에서 로그아웃</Button>
        </section>
        <section>
          <h3 className="text-xs font-semibold mb-2">비밀번호 변경</h3>
          <form onSubmit={changePassword} className="space-y-2">
            <input type="password" aria-label="현재 비밀번호" value={cur} onChange={e=>setCur(e.target.value)} autoComplete="current-password" required className="w-full border border-line rounded-lg px-3 py-2 text-sm text-ink"/>
            <input type="password" aria-label="새 비밀번호 (8자 이상)" value={next} onChange={e=>setNext(e.target.value)} autoComplete="new-password" required minLength={8} className="w-full border border-line rounded-lg px-3 py-2 text-sm text-ink"/>
            <Button primary type="submit" className="w-full">비밀번호 바꾸기</Button>
            {msg&&<p role="status" className="text-xs text-muted">{msg}</p>}
          </form>
        </section>
      </div>;
    }

    function PushSettings(){
      const [state,setState]=useState('loading');
      const [config,setConfig]=useState(null);
      const [msg,setMsg]=useState('');
      const [busy,setBusy]=useState(false);
      async function refresh(){
        if(!pushSupported()){setState('unsupported');return;}
        try{
          const r=await fetch('/api/v1/push/config');
          const c=await r.json();
          setConfig(c);
          if(!c.enabled){setState('unavailable');return;}
          if(Notification.permission==='denied'){setState('blocked');return;}
          setState(await currentSubscription()?'on':'off');
        }catch(e){setState('error');}
      }
      useEffect(()=>{refresh();},[]);
      async function turnOn(){
        setBusy(true);setMsg('');
        try{
          const result=await enablePush({publicKey:config.public_key,authHeaders});
          if(result.ok){setState('on');setMsg('이 기기에서 알림을 켰어요. 일정이 시작되기 10분 전에 알려 드려요.');}
          else if(result.reason==='denied')setMsg('알림 권한이 허용되지 않았어요. 브라우저 설정에서 알림을 허용해 주세요.');
          else setMsg(result.message||'알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        }catch(e){setMsg('알림을 켜지 못했어요. 이 브라우저에서는 지원하지 않을 수 있어요.');}
        finally{setBusy(false);refresh();}
      }
      async function turnOff(){
        setBusy(true);setMsg('');
        try{
          const result=await disablePush({authHeaders});
          setMsg(result.ok?'이 기기의 알림을 껐어요.':(result.message||'알림을 끄지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
        }catch(e){setMsg('알림을 끄지 못했어요. 잠시 뒤 다시 시도해 주세요.');}
        finally{setBusy(false);refresh();}
      }
      async function sendTest(){
        setBusy(true);setMsg('');
        try{
          const r=await fetch('/api/v1/push/test',{method:'POST',headers:authHeaders()});
          const b=await r.json().catch(()=>({}));
          setMsg(r.ok?'테스트 알림을 보냈어요. 잠시 뒤 도착해요.':(typeof b.message==='string'?b.message:'보내지 못했어요.'));
        }finally{setBusy(false);}
      }
      const notes={
        loading:'확인하는 중…',
        unsupported:'이 브라우저는 푸시 알림을 지원하지 않아요. iPhone은 홈 화면에 추가한 앱에서만 쓸 수 있어요.',
        unavailable:'이 서버에는 아직 푸시 알림이 설정되지 않았어요.',
        blocked:'이 브라우저에서 알림이 차단돼 있어요. 브라우저 설정에서 허용한 뒤 다시 시도해 주세요.',
        error:'상태를 확인하지 못했어요. 연결을 확인해 주세요.',
      };
      return <div className="space-y-3">
        <p className="text-xs leading-5 text-muted">학습 일정이 시작되기 10분 전에 알려 드려요. 알림은 이 기기에서만 켜지고, 기기마다 따로 설정해요.</p>
        {notes[state]&&<p role="status" className="text-xs leading-5 text-amber-900 rounded-lg bg-amber-50 border border-amber-200 p-3">{notes[state]}</p>}
        {state==='off'&&<Button primary className="w-full" disabled={busy} onClick={turnOn}>이 기기에서 알림 켜기</Button>}
        {state==='on'&&<><p className="text-xs text-emerald-800">이 기기에서 알림이 켜져 있어요.</p><Button className="w-full" disabled={busy} onClick={sendTest}>테스트 알림 보내기</Button><Button className="w-full" disabled={busy} onClick={turnOff}>이 기기에서 알림 끄기</Button></>}
        {msg&&<p role="status" className="text-xs leading-5 text-muted">{msg}</p>}
        <p className="text-[11px] leading-5 text-muted">알림 내용은 암호화되어 브라우저 제조사의 푸시 서비스(Google, Apple, Mozilla, Microsoft)를 거쳐 전달돼요. 자세한 내용은 <a className="underline" href="/privacy.html">개인정보 처리방침</a>을 확인하세요.</p>
      </div>;
    }

    // 앱에서는 서버를 거치지 않고 휴대폰이 직접 알린다
    function NativeReminder(){
      const read=()=>{try{return JSON.parse(native().reminder());}catch(e){return {on:false,blocked:false,exact:true};}};
      const [state,setState]=useState(read);
      const [widget,setWidget]=useState('');
      useEffect(()=>{
        const on=()=>setState(read());
        ['routine:reminder','focus'].forEach(n=>window.addEventListener(n,on));
        return()=>['routine:reminder','focus'].forEach(n=>window.removeEventListener(n,on));
      },[]);
      return <div className="space-y-4">
        <label className="flex min-h-14 items-center justify-between gap-4 text-sm"><span>학습 시작 전에 알려 주기<span className="mt-1 block text-xs text-muted">시작 5~15분 전에 이 휴대폰에서 울려요.</span></span><input type="checkbox" role="switch" className="h-7 w-7 shrink-0" checked={state.on} onChange={e=>native().setReminder(e.target.checked)}/></label>
        {state.blocked&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">휴대폰 설정에서 이 앱의 알림이 꺼져 있어요. 설정에서 허용한 뒤 다시 켜 주세요.</p>}
        {!state.exact&&<div className="space-y-2 rounded-lg bg-paper p-3 text-xs leading-5 text-muted"><p>타이머가 끝나는 알림이 몇 분 늦을 수 있어요. 휴대폰에서 ‘알람 및 리마인더’를 허용하면 제시간에 울려요.</p><Button className="min-h-11 w-full" onClick={()=>native().askExact()}>제시간에 울리게 허용하기</Button></div>}
        <Button className="min-h-12 w-full" onClick={()=>setWidget(native().addWidget()?'':'홈 화면을 길게 누르고 위젯 목록에서 커리큘럼 루틴을 골라 주세요.')}>홈 화면에 오늘 할 일 놓기</Button>
        {widget&&<p role="status" className="text-xs text-muted">{widget}</p>}
      </div>;
    }

    function DeleteAccountForm(){
      const [password,setPassword]=useState('');
      const [error,setError]=useState('');
      const [busy,setBusy]=useState(false);
      async function submit(e){
        e.preventDefault();setError('');setBusy(true);
        try{
          const r=await fetch('/api/v1/auth/account',{method:'DELETE',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({password})});
          if(!r.ok){const body=await r.json().catch(()=>({}));setError(typeof body.message==='string'?body.message:'계정을 삭제하지 못했어요.');return;}
          LOCAL_KEYS.forEach(k=>localStorage.removeItem(k));
          location.reload();
        }catch(err){setError('서버에 연결하지 못했어요.');}
        finally{setBusy(false);}
      }
      return <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-muted leading-5">계정과 모든 학습 데이터(커리큘럼, 학습, 일정, 기록, 모은 휴식)가 서버에서 영구 삭제됩니다. 확인하려면 비밀번호를 입력하세요.</p>
        <input type="password" aria-label="비밀번호 확인" className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/>
        {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-lg bg-red-700 text-white py-2 text-sm font-semibold">계정 영구 삭제</button>
      </form>;
    }

    function App(){
      const initial=useRef(null);
      if(!initial.current){
        try{
          const raw=localStorage.getItem(STORE);
          if(raw){
            let parsed=null;
            try{parsed=JSON.parse(raw);}catch(e){}
            if(validData(parsed))initial.current=parsed;
            else{localStorage.setItem(CORRUPT_KEY,raw);initial.current=createInitial();}
          }else initial.current=createInitial();
        }catch(e){initial.current=createInitial();}
      }
      const [data,setData]=useState(initial.current);
      const [view,setView]=useState('today');
      const [week,setWeek]=useState(weekStart(serviceToday()));
      const [selectedDay,setSelectedDay]=useState(serviceToday());
      const [query,setQuery]=useState('');
      const [courseFilter,setCourseFilter]=useState('all');
      const [mobile,setMobile]=useState(false);
      const [modal,setModal]=useState(null);
      const [toast,setToast]=useState('');
      const [undo,setUndo]=useState(null);
      const [settingsTab,setSettingsTab]=useState('curricula');
      const [focus,setFocus]=useState(false);
      const [studyTheme,setStudyTheme]=useState(()=>{try{return localStorage.getItem('curriculum-routine-theme')==='dark'?'dark':'light';}catch{return 'light';}});
      useEffect(()=>{
        document.documentElement.dataset.studyTheme=studyTheme;
        try{localStorage.setItem('curriculum-routine-theme',studyTheme);}catch{/* 테마 저장 실패는 학습을 막지 않는다 */}
        native()?.dark(studyTheme==='dark');
      },[studyTheme]);
      const [,refresh]=useState(0);
      const [storageError,setStorageError]=useState(false);
      const [token,setToken]=useState(()=>localStorage.getItem(TOKEN));
      const [sync,setSync]=useState('idle');
      const [authNote,setAuthNote]=useState('');
      const [demo,setDemo]=useState(false),[authStart,setAuthStart]=useState('login'); // 둘러보기: 보기 계획을 만져 볼 수 있고, 나가면 사라진다
      const startDemo=()=>{setData(createSample(today));setView('today');setDemo(true);};
      const endDemo=to=>{setAuthStart(to);setDemo(false);setData(createInitial());setUndo(null);setModal(null);setFocus(false);setView('today');};
      const serverRev=useRef(null),syncBusy=useRef(false),latest=useRef(data),conflictRev=useRef(null);
      latest.current=data;
      const fileRef=useRef(null);
      const today=serviceToday();
      const days=Array.from({length:7},(_,i)=>addDays(week,i));
      const taskOf=s=>data.tasks.find(t=>t.id===s.task);
      const courseOf=s=>data.curricula.find(c=>c.id===taskOf(s)?.cur)||COLORS[0];
      const [bad,setBad]=useState(false); // 못 한 일을 알릴 때는 체크 대신 느낌표를 보인다
      const notify=(message,failed=false)=>{setBad(failed);setToast(message);};
      const close=()=>setModal(null);

      useEffect(()=>{
        if(demo)return;
        try{localStorage.setItem(STORE,JSON.stringify(data));setStorageError(false);}
        catch(e){setStorageError(true);}
      },[data]);
      function baseGet(){const v=localStorage.getItem(BASE_KEY);return v===null?null:Number(v);}
      function baseSet(v){try{localStorage.setItem(BASE_KEY,String(v));}catch(e){}}
      function backupSet(d){try{localStorage.setItem(CONFLICT_KEY,JSON.stringify(d));}catch(e){}}
      function sessionEnded(){
        let note='로그인이 만료됐어요. 다시 로그인해 주세요.';
        if(hasUnsynced()){
          try{
            localStorage.setItem(EXPIRED_PREFIX+(localStorage.getItem(USER_KEY)||'?'),JSON.stringify({data:latest.current,base:serverRev.current??baseGet(),conflict:localStorage.getItem(CONFLICT_KEY)}));
            note='로그인이 만료됐어요. 저장되지 않은 변경은 이 기기에 보관했어요. 같은 아이디로 로그인하면 이어집니다.';
          }catch(e){return setSync('error');}
        }
        [TOKEN,STORE,BASE_KEY,CONFLICT_KEY,GEMINI_KEY].forEach(k=>localStorage.removeItem(k));
        serverRev.current=null;setSync('idle');setAuthNote(note);setData(createInitial());setUndo(null);setModal(null);setToken(null);
      }
      function signedIn(newToken,username){
        localStorage.setItem(TOKEN,newToken);localStorage.setItem(USER_KEY,username);
        try{
          const kept=JSON.parse(localStorage.getItem(EXPIRED_PREFIX+username));
          if(kept&&validData(kept.data)){
            if(kept.base!==null)baseSet(kept.base);
            if(kept.conflict)localStorage.setItem(CONFLICT_KEY,kept.conflict);
            setData(kept.data);
            localStorage.removeItem(EXPIRED_PREFIX+username);
          }
        }catch(e){}
        setAuthNote('');setToken(newToken);
      }
      async function loadState(){
        if(!localStorage.getItem(TOKEN))return;
        try{
          const r=await fetch('/api/v1/state',{headers:authHeaders()});
          if(r.status===401){sessionEnded();return;}
          if(!r.ok)throw new Error('load');
          const body=await r.json();
          const serverRevision=body.data?body.data.revision:0;
          if(localStorage.getItem(CONFLICT_KEY)){conflictRev.current=serverRevision;serverRev.current=null;setSync('conflict');return;}
          const base=baseGet(),local=latest.current;
          const pending=base!==null&&local.revision>base;
          // 첫 저장이 한 번도 성공하지 못한 기록은 지우지 않는다.
          const neverSaved=base===null&&(local.curricula.length>0||local.tasks.length>0||local.fixed.length>0);
          if(neverSaved&&!body.data){serverRev.current=0;setSync('pending');pushState();return;}
          if(neverSaved){backupSet(local);conflictRev.current=serverRevision;serverRev.current=null;setData(body.data);setSync('conflict');return;}
          if(!pending){
            if(body.data){const same=serverRev.current===serverRevision&&local.revision===serverRevision;serverRev.current=serverRevision;baseSet(serverRevision);if(!same)setData(body.data);setSync('saved');}
            else{serverRev.current=0;setData(createInitial());setSync('pending');}
          }else if(serverRevision===base){
            serverRev.current=base;setSync('pending');pushState();
          }else{
            backupSet(local);conflictRev.current=serverRevision;serverRev.current=null;
            if(body.data)setData(body.data);
            setSync('conflict');
          }
        }catch(e){setSync('offline');}
      }
      async function restoreLocal(){
        const raw=localStorage.getItem(CONFLICT_KEY);if(!raw)return;
        try{
          const r=await fetch('/api/v1/state',{headers:authHeaders()});
          if(!r.ok)throw new Error('load');
          const body=await r.json();
          const sr=body.data?body.data.revision:0;
          const b=JSON.parse(raw);
          localStorage.removeItem(CONFLICT_KEY);
          serverRev.current=sr;setData({...b,revision:sr+1});setSync('pending');
        }catch(e){setSync('offline');}
      }
      function keepServer(){
        localStorage.removeItem(CONFLICT_KEY);localStorage.removeItem(BASE_KEY);serverRev.current=null;loadState();
      }
      async function pushState(){
        if(syncBusy.current||serverRev.current===null||!localStorage.getItem(TOKEN)||latest.current.revision===serverRev.current)return;
        const snap=latest.current;
        syncBusy.current=true;
        let again=false;
        try{
          const r=await fetch('/api/v1/state',{method:'PUT',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({base_revision:serverRev.current,data:snap})});
          if(r.status===401){sessionEnded();}
          else if(r.status===409){backupSet(snap);serverRev.current=null;setSync('conflict');}
          else if(r.status===422){const body=await r.json().catch(()=>({}));setSync('error');notify(typeof body.message==='string'?body.message:'배치 규칙에 어긋나 저장하지 못했어요. 변경을 되돌려 주세요.');}
          else if(!r.ok){setSync('retry');}
          else{serverRev.current=snap.revision;baseSet(snap.revision);localStorage.removeItem(CONFLICT_KEY);setSync('saved');again=true;}
        }catch(e){setSync('offline');}
        syncBusy.current=false;
        if(again&&latest.current.revision!==serverRev.current)pushState();
      }
      useEffect(()=>{
        if(!toast)return;
        const t=setTimeout(()=>setToast(''),6000);
        return()=>clearTimeout(t);
      },[toast]);
      useEffect(()=>{loadState();},[token]);
      useEffect(()=>{
        if(sync!=='retry'&&sync!=='offline')return;
        const t=setInterval(()=>{if(serverRev.current===null)loadState();else pushState();},15000);
        return()=>clearInterval(t);
      },[sync]);
      useEffect(()=>{pushState();},[data]);
      useEffect(()=>{const on=()=>{if(serverRev.current===null)loadState();else pushState();};window.addEventListener('online',on);return()=>window.removeEventListener('online',on);},[]);
      // 다른 기기에서 바꾼 것을 다시 열 때마다 받아 온다. 오래 열어 둔 화면이 옛 계획으로 충돌을 만들지 않게 한다.
      useEffect(()=>{
        const on=()=>{
          if(document.visibilityState!=='visible')return;
          refresh(n=>n+1);
          if(serverRev.current!==null&&!syncBusy.current&&latest.current.revision===serverRev.current)loadState();
        };
        document.addEventListener('visibilitychange',on);
        return()=>document.removeEventListener('visibilitychange',on);
      },[]);
      // 위젯이나 알림에서 온 주소: ?slot=일정, ?view=화면, ?focus=1
      useEffect(()=>{
        if(!token||!location.search)return;
        const q=new URLSearchParams(location.search);
        if(NAV.some(n=>n.id===q.get('view')))setView(q.get('view'));
        if(q.get('new')==='task')setModal({type:'task'});
        if(q.get('focus')&&latest.current.session)setFocus(true);
        else if(latest.current.slots.some(s=>s.id===q.get('slot')))setModal({type:'slot',id:q.get('slot')});
        history.replaceState(null,'',location.pathname);
      },[token]);
      // 앱: 위젯과 알림에 오늘 할 일을 알리고, 뒤로 가기로 창을 닫는다
      useEffect(()=>{native()?.sync(JSON.stringify(token?nativeSnapshot(data,addDays(today,-1),addDays(today,14)):{slots:[],session:null}));},[data,token,today]);
      const canBack=(!!token||demo)&&(focus||!!modal||mobile||view!=='today');
      const back=useRef(false);back.current=canBack;
      useEffect(()=>{native()?.canBack(canBack);if(canBack)mark();},[canBack]);
      // 웹: 뒤로 갈 곳이 있을 때만 발자국을 하나 남겨서, 뒤로 가기가 앱을 떠나지 않고 창이나 탭을 하나씩 닫게 한다
      function mark(){if(!native()&&!history.state?.routine)history.pushState({routine:1},'');}
      useEffect(()=>{
        const on=()=>{if(!back.current)return;window.dispatchEvent(new Event('routine:back'));setTimeout(()=>{if(back.current)mark();},50);};
        window.addEventListener('popstate',on);
        return()=>window.removeEventListener('popstate',on);
      },[]);
      useEffect(()=>{
        const on=()=>{if(focus)setFocus(false);else if(modal)setModal(null);else if(mobile)setMobile(false);else setView('today');};
        window.addEventListener('routine:back',on);
        return()=>window.removeEventListener('routine:back',on);
      },[focus,modal,mobile]);
      function hasUnsynced(){
        if(localStorage.getItem(CONFLICT_KEY))return true;
        const base=serverRev.current??baseGet();
        if(base!==null)return latest.current.revision!==base;
        return latest.current.revision>1;
      }
      function logout(everywhere){
        fetch(everywhere?'/api/v1/auth/logout-all':'/api/v1/auth/logout',{method:'POST',headers:authHeaders()}).catch(()=>{});
        LOCAL_KEYS.forEach(k=>localStorage.removeItem(k));
        serverRev.current=null;setData(createInitial());setUndo(null);setToken(null);setModal(null);
      }
      function requestLogout(everywhere=false){
        if(demo)return endDemo('login');
        if(hasUnsynced())setModal({type:'logout',everywhere});else logout(everywhere);
      }
      function exportUnsynced(){
        let source=latest.current;
        try{source=JSON.parse(localStorage.getItem(CONFLICT_KEY))||source;}catch(e){}
        download(source);
      }
      function mutate(fn,message,keepModal=false){
        const next=clone(data);
        try{
          fn(next);
          next.revision=data.revision+1;
          setUndo(clone(data));setData(next);
          if(message)notify(typeof message==='function'?message():message);
          if(!keepModal)setModal(null);
        }catch(e){notify(e.message||'변경을 적용하지 못했어요.',true);}
      }
      const ledger=(d,label,amount)=>{
        if(d.save+amount<0)throw new Error('모은 휴식이 부족해요.');
        const before=d.save;d.save=Math.min(240,d.save+amount);const applied=d.save-before;
        if(applied)d.ledger.unshift({id:uid(),label,amount:applied,day:today});
      };
      const todaySlots=data.slots.filter(s=>s.day===today&&s.status!=='CANCELLED').sort((a,b)=>a.start-b.start);
      const weekly=data.slots.filter(s=>s.day>=week&&s.day<=days[6]&&s.status!=='CANCELLED');
      const planned=weekly.reduce((a,s)=>a+s.dur,0);
      const actual=weekly.reduce((a,s)=>a+(s.actual||0),0);
      const percent=planned?Math.round(actual/planned*100):0;
      const pending=data.slots.filter(s=>s.status==='PLANNED'&&(s.day<today||(s.day===today&&s.start+s.dur<currentMinute(today)))).sort((a,b)=>a.day===b.day?a.start-b.start:a.day<b.day?-1:1);
      const weekName=week===weekStart(today)?'이번 주':`${+week.slice(5,7)}월 ${+week.slice(8)}일 주`;
      const thisWeekSlots=data.slots.filter(s=>s.day>=weekStart(today)&&s.day<=addDays(weekStart(today),6)&&s.status!=='CANCELLED');
      const thisWeek=Math.round(thisWeekSlots.reduce((a,s)=>a+(s.actual||0),0)/(thisWeekSlots.reduce((a,s)=>a+s.dur,0)||1)*100);
      const nextDay=data.slots.filter(s=>s.day>today&&s.status==='PLANNED').reduce((m,s)=>!m||s.day<m?s.day:m,'');
      const activeSlot=data.session&&data.slots.find(s=>s.id===data.session.slotId);
      const shown=s=>{
        const t=taskOf(s);
        return t&&(courseFilter==='all'||t.cur===courseFilter)&&(!query||`${t.title} ${courseOf(s).name}`.toLowerCase().includes(query.toLowerCase()));
      };
      const totalRemaining=data.tasks.filter(t=>!t.archived).reduce((a,t)=>a+remaining(data,t.id),0);

      const lateMessage=(d,curId)=>{
        const r=deadlineReport(d,curId);
        // 패스하거나 지워서 비어 있을 뿐이면 자동 배치로 들어간다. 정말 자리가 없을 때만 늘리라고 한다.
        if(r.late&&!r.after&&!deadlineReport(calculatePlan(d),curId).late)return `아직 날짜를 정하지 않은 분량이 ${nf(r.unplaced)}분 있어요. ‘자동 배치’를 누르면 목표일 안에 넣어 드려요.`;
        return r.late?`목표일까지 ${nf(r.late)}분이 들어가지 않아요. 하루 약 ${r.extraPerDay}분을 늘리거나 목표일을 미뤄 주세요.`:'';
      };
      function goTo(id){setView(id);setMobile(false);}
      function shiftWeek(n){const next=addDays(week,n*7);setWeek(next);setSelectedDay(next);}
      function openPreview(){
        const next=calculatePlan(data);
        setModal({type:'preview',next,revision:data.revision,created:Date.now()});
      }
      function startSession(slot){
        if(data.session&&data.session.slotId!==slot.id){notify('다른 학습의 세션이 진행 중이에요. 먼저 종료해 주세요.',true);return;}
        mutate(d=>{d.session={slotId:slot.id,elapsed:0,started:Date.now(),running:true};});
        setFocus(true);native()?.askNotify();
        const url=taskOf(slot)?.url;
        if(url)window.open(url,'_blank','noopener,noreferrer');
      }
      const toggleTimer=()=>mutate(d=>{const s=d.session;if(s.running)s.elapsed+=Date.now()-s.started;s.running=!s.running;s.started=Date.now();},null,true);
      const stopTimer=message=>mutate(d=>{addFocus(d,sessionMs(d.session));d.session=null;},message,true);
      const slotWhen=s=>`${s.day===today?'오늘':s.day===addDays(today,1)?'내일':`${shortDate(s.day)}(${DAY_NAMES[dayIndex(s.day)]})`} ${hm(s.start)}`;
      function record(slotId,rate,difficulty){
        let again=null;const reviews=[];let lost=false;
        mutate(d=>{
          const s=d.slots.find(x=>x.id===slotId),task=d.tasks.find(t=>t.id===s.task);
          if(s.status!=='PLANNED')throw new Error('이미 기록한 학습이에요.');
          const done=rate===1?s.dur:Math.round(s.dur*rate/5)*5;
          s.actual=done;s.status=done===s.dur?'DONE':done>0?'PARTIAL':'MISSED';s.difficulty=difficulty;
          if(d.session?.slotId===s.id){addFocus(d,sessionMs(d.session));d.session=null;}
          if(s.kind==='study'){
            const left=s.dur-done;
            if(left>=10){again=place(d,s.task,left,addDays(s.day>today?s.day:today,1),{parent:s.id});lost=!again;}
            if(rate===1){
              const courseEarned=d.slots.filter(z=>d.tasks.find(t=>t.id===z.task)?.cur===task.cur).reduce((a,z)=>a+(z.saveEarned||0),0);
              const earned=Math.max(0,Math.min(10,240-d.save,240-courseEarned));
              if(earned){s.saveEarned=earned;ledger(d,'학습 완료 적립',earned);}
              if(d.mode==='recovery'){d.recovery++;if(d.recovery>=3){d.mode='normal';d.recovery=0;}}
              const schedule=difficulty==='쉬움'?[[5,10]]:difficulty==='어려움'?[[0,15],[1,15],[4,15]]:[[0,10],[3,15],[7,10]];
              schedule.forEach(([offset,dur])=>{const r=place(d,s.task,dur,addDays(s.day>today?s.day:today,offset),{kind:'review',parent:s.id,source:s.id});if(r)reviews.push(r);});
            }
          }else{
            if(done===0&&!s.retried)again=place(d,s.task,s.dur,addDays(today,1),{kind:'review',parent:s.id,source:s.source,retried:true});
            if(done===s.dur&&difficulty==='쉬움'){
              s.mastered=true;
              d.slots.forEach(z=>{if(z.source===s.source&&z.status==='PLANNED') {z.status='CANCELLED';z.cancelReason='MASTERED';z.cancelledBy=s.id;}});
            }
            if(done>0&&difficulty==='어려움'&&!d.slots.some(z=>z.source===s.source&&z.extra)){
              place(d,s.task,10,addDays(today,2),{kind:'review',parent:s.id,source:s.source,extra:true});
            }
          }
        },()=>again?`기록했어요. 남은 ${again.dur}분은 ${slotWhen(again)}에 넣었어요.`:lost?'기록했어요. 남은 분량을 넣을 빈 시간이 없어 미배치로 두었어요.':reviews.length?`기록했어요. 첫 복습은 ${slotWhen(reviews[0])}이에요.`:'학습 결과를 기록했어요.');
      }
      // 며칠 쉬었다 돌아왔을 때 밀린 일정을 하나씩 누르지 않게 한 번에 정리한다.
      function clearOverdue(){
        const ids=new Set(pending.filter(s=>data.session?.slotId!==s.id).map(s=>s.id));
        mutate(d=>{
          const touched=new Set();
          d.slots.forEach(s=>{if(ids.has(s.id)){s.status='MISSED';s.actual=0;if(s.kind==='study')touched.add(s.task);}});
          if(touched.size)d.slots=calculatePlan(d).slots;
        },`밀린 일정 ${ids.size}개를 정리하고 남은 분량을 다시 배치했어요.`);
      }
      function revertRecord(slotId){
        mutate(d=>{
          const s=d.slots.find(x=>x.id===slotId);
          const descendants=new Set([s.id]);
          for(let i=0;i<d.slots.length;i++)d.slots.forEach(z=>{if(descendants.has(z.parent))descendants.add(z.id);});
          const children=d.slots.filter(z=>z.id!==s.id&&descendants.has(z.id));
          if(children.some(z=>!['PLANNED','CANCELLED'].includes(z.status)))throw new Error('이미 기록된 후속 학습을 먼저 되돌려 주세요.');
          if(s.saveEarned&&d.save<s.saveEarned)throw new Error('사용한 모은 휴식을 먼저 복구해야 기록을 되돌릴 수 있어요.');
          d.slots=d.slots.filter(z=>!children.includes(z));
          d.slots.forEach(z=>{if(z.cancelledBy===s.id){z.status='PLANNED';delete z.cancelledBy;}});
          const change=(s.defended?30:0)-(s.saveEarned||0);
          if(change)ledger(d,'학습 기록 되돌리기',change);
          Object.assign(s,{status:'PLANNED',actual:0,difficulty:null,saveEarned:0,defended:false,mastered:false});
        },'학습 기록과 미기록 후속 일정을 되돌렸어요.');
      }
      function moveSlot(id,day,start){
        mutate(d=>{
          const s=d.slots.find(x=>x.id===id);
          if(s.status!=='PLANNED'||d.session?.slotId===id)throw new Error('기록했거나 실행 중인 일정은 이동할 수 없어요.');
          if(day<today||(day===today&&start<currentMinute(today)))throw new Error('지난 시간으로 옮길 수 없어요.');
          if(start<d.settings.start||start+s.dur>d.settings.end)throw new Error('학습 가능 시간 밖이에요.');
          const other=d.slots.filter(z=>z.id!==id&&z.day===day&&!['CANCELLED','MISSED'].includes(z.status));
          if(other.reduce((a,z)=>a+z.dur,0)+s.dur>capacity(d,day)+(s.kind==='review'?30:0))throw new Error('해당 날짜의 학습 상한을 넘어요.');
          if(other.some(z=>start<z.start+z.dur+d.settings.break&&start+s.dur+d.settings.break>z.start)||fixedFor(d,day).some(f=>start<f.end&&start+s.dur>f.start))throw new Error('다른 일정 또는 휴식 시간과 겹쳐요.');
          const t=d.tasks.find(t=>t.id===s.task);
          if(t.pre&&d.slots.some(z=>z.task===t.pre&&z.status!=='CANCELLED'&&(z.day>day||(z.day===day&&z.start+z.dur+d.settings.break>start))))throw new Error('선행 학습이 끝난 이후로 옮겨 주세요.');
          Object.assign(s,{day,start,pinned:true});
        },'일정을 이동하고 시간을 고정했어요.');
      }
      // 내일로 미룬다. 같은 시각이 안 되면 내일 다른 시간, 내일이 꽉 찼으면 자리가 나는 가장 가까운 날을 찾는다.
      function postpone(id){
        let put=null,also=0;
        mutate(d=>{
          const s=d.slots.find(x=>x.id===id),before=new Map(d.slots.map(z=>[z.id,z.day+z.start]));
          if(s.status!=='PLANNED'||d.session?.slotId===id)throw new Error('기록했거나 실행 중인 일정은 이동할 수 없어요.');
          put=shiftBack(d,id,addDays(s.day>today?s.day:today,1));
          if(!put)throw new Error('옮길 빈 시간을 찾지 못했어요. 계획의 학습 가능 시간을 늘리거나 ‘오늘은 패스’를 눌러 주세요.');
          also=d.slots.filter(z=>z.id!==id&&before.get(z.id)!==z.day+z.start).length;
        },()=>put.day===addDays(today,1)?`${slotWhen(put)}로 옮겼어요.${also?` 같은 과정의 뒤 일정 ${also}개도 한 칸씩 밀었어요.`:''}`:`내일은 자리가 없어서 ${slotWhen(put)}로 옮겼어요.${also?` 같은 과정의 뒤 일정 ${also}개도 한 칸씩 밀었어요.`:''}`);
      }
      function download(source=data){
        saveText(`커리큘럼-루틴-${today}.json`,JSON.stringify(source,null,2));
        if(!native())notify('백업 파일을 내보냈어요.');
      }
      async function importFile(event){
        const file=event.target.files?.[0];event.target.value='';if(!file)return;
        try{
          const parsed=JSON.parse(await file.text());
          if(!validData(parsed))throw new Error('이 화면에서 내보낸 v2.1 백업 파일인지 확인해 주세요.');
          setModal({type:'import',parsed});
        }catch(e){notify(e instanceof SyntaxError?'JSON 형식이 아니어서 읽을 수 없어요.':e.message||'백업 파일을 읽지 못했어요.');}
      }

      const Sidebar=useStable(()=> <aside className="studio-sidebar flex h-full flex-col bg-white border-r border-line px-4 py-6">
        <a href="#" onClick={e=>{e.preventDefault();goTo('cal');}} className="flex items-center gap-2.5 px-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white"><Layers className="h-5 w-5" aria-hidden="true"/></span>
          <span className="text-[17px] font-semibold tracking-tight">커리큘럼 루틴<span className="block text-[10px] font-normal text-muted mt-0.5">ACADEMIC PLANNER / 02</span></span>
        </a>
        <div className="mt-9 px-3 text-[11px] font-medium tracking-wide text-muted">나의 학습 공간</div>
        <nav aria-label="주 메뉴" className="mt-3 space-y-1">
          {NAV.map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>goTo(id)} aria-current={view===id?'page':undefined} className={`flex items-center gap-3 rounded-lg w-full px-3 py-3 text-[13px] ${view===id?'bg-[#eef2ff] text-brand font-semibold':'text-muted hover:bg-paper'}`}>
            <Icon className="w-[18px] h-[18px]" aria-hidden="true"/>{label}
            {view===id&&<span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand"/>}
          </button>)}
        </nav>
        <div className="mt-8 flex items-center justify-between px-3"><h2 className="text-[11px] font-medium text-muted">내 커리큘럼</h2><IconButton icon={Plus} label="커리큘럼 추가" className="!p-1" onClick={()=>setModal({type:'curriculum'})}/></div>
        <div className="mt-2 space-y-1">
          {data.curricula.filter(c=>!c.archived).map(c=><button key={c.id} type="button" onClick={()=>{setCourseFilter(c.id);goTo('cal');}} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs hover:bg-paper ${courseFilter===c.id?'bg-paper font-medium':''}`}>
            <span className="h-2 w-2 rounded-[3px] shrink-0" style={{background:c.color}}/><span className="truncate">{c.name}</span>
          </button>)}
          {courseFilter!=='all'&&<button type="button" className="px-3 py-2 text-xs text-brand hover:underline" onClick={()=>setCourseFilter('all')}>전체 커리큘럼 보기</button>}
        </div>
        <div className="mt-8 rounded-xl bg-[#f1f5ff] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#4338ca]"><Heart className="w-4 h-4" aria-hidden="true"/>완벽함보다 꾸준함</div>
          <p className="mt-2 text-[11px] leading-5 text-muted">쉬어 가는 날도 계획의 일부예요.<br/>오늘의 에너지에 맞춰 시작하세요.</p>
          <button type="button" onClick={()=>setModal({type:'mode'})} className="mt-3 flex items-center gap-1 text-xs font-medium text-brand hover:underline">학습 모드 살펴보기<ArrowRight className="h-3 w-3" aria-hidden="true"/></button>
        </div>
        <div className="mt-auto pt-9">
          <button type="button" onClick={()=>setModal({type:'policies'})} className="flex items-center gap-2 px-3 py-2 text-xs text-muted hover:text-brand"><Info className="w-4 h-4" aria-hidden="true"/>이용 안내 및 확정 정책</button>
          <div className="mt-4 border-t border-line px-2 pt-4 flex items-center gap-2.5">
            <span className="grid place-items-center w-9 h-9 rounded-full bg-[#eef2ff] text-xs font-semibold">나</span>
            <div className="min-w-0"><div className="text-xs font-medium">나의 학습 공간</div><div className="mt-1 flex items-center gap-1 text-[10px] text-muted"><span className={`w-1.5 h-1.5 rounded-full ${sync==='saved'?'bg-[#10b981]':'bg-[#d97706]'}`}/>{syncLabel||'서버 연결 확인 중'}</div></div>
          </div>
        </div>
      </aside>);

      const CalendarView=useStable(function CalendarView(){
        const visible=weekly.filter(shown);
        const from=Math.floor(Math.min(data.settings.start,...weekly.map(s=>s.start))/60)*60;
        const to=Math.min(1440,Math.ceil(Math.max(data.settings.end,...weekly.map(s=>s.start+s.dur))/60)*60);
        return <section className="studio-calendar rounded-xl border border-line bg-white shadow-panel overflow-hidden" aria-label="주간 학습 시간표">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-line">
            <div className="flex items-center gap-2"><span className="text-sm font-semibold">{weekName} 학습 일정</span><span className="text-[11px] text-muted">{visible.length}개</span></div>
            <div className="flex items-center gap-2">
              <label htmlFor="calendar-course" className="sr-only">커리큘럼 필터</label>
              <select id="calendar-course" value={courseFilter} onChange={e=>setCourseFilter(e.target.value)} className="max-w-[145px] bg-white text-xs text-muted border border-line rounded-md px-2 py-1.5">
                <option value="all">전체 커리큘럼</option>{data.curricula.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <IconButton icon={Plus} label="학습 추가" className="!p-1.5" onClick={()=>setModal({type:'task'})}/>
            </div>
          </div>
          <div className="md:hidden grid grid-cols-7 gap-1 border-b border-line p-2">
            {days.map(day=><button type="button" key={day} onClick={()=>setSelectedDay(day)} className={`rounded-lg py-2 text-xs ${selectedDay===day?'bg-brand text-white':'text-muted hover:bg-paper'}`}>{DAY_NAMES[dayIndex(day)]}<span className="block mt-1 font-semibold">{+day.slice(8)}</span></button>)}
          </div>
          {!visible.length&&(query||courseFilter!=='all')&&<div className="border-b border-line bg-paper px-4 py-3 text-xs text-muted">조건에 맞는 일정이 없어요. <button type="button" className="text-brand underline" onClick={()=>{setQuery('');setCourseFilter('all');}}>필터 초기화</button></div>}
          <div className="max-h-[670px] overflow-y-auto scrollbar">
            <div className="calendar-grid sticky top-0 z-20 bg-white border-b border-line">
              <div className="grid place-items-center text-[9px] text-muted">시간</div>
              {days.map(day=>{
                const load=data.slots.filter(s=>s.day===day&&s.status!=='CANCELLED').reduce((a,s)=>a+s.dur,0);
                return <div key={day} className={`calendar-day ${day===selectedDay?'selected-day':''} text-center border-l border-line py-3 ${day===today?'bg-[#f5f7ff]':''}`}>
                  <div className={`text-[11px] ${day===today?'text-brand':'text-muted'}`}>{DAY_NAMES[dayIndex(day)]}요일</div>
                  <div className={`mx-auto my-1 grid place-items-center w-7 h-7 text-base font-semibold rounded-full ${day===today?'bg-brand text-white':''}`}>{+day.slice(8)}</div>
                  <div className="text-[9px] text-muted">{data.rest[day]?'공식 휴식일':`${load} / ${capacity(data,day)}분${load>capacity(data,day)&&data.slots.some(s=>s.day===day&&s.kind==='review'&&s.status!=='CANCELLED')?' (복습 포함)':''}`}</div>
                </div>;
              })}
            </div>
            <div className="calendar-grid relative">
              <div className="relative bg-white" style={{height:to-from}}>
                {Array.from({length:(to-from)/60},(_,i)=><span key={i} className="absolute right-1 whitespace-nowrap text-[9px] text-muted tabular-nums" style={{top:i*60+5}}>{hm(from+i*60)}</span>)}
              </div>
              {days.map(day=><div key={day} className={`calendar-day ${day===selectedDay?'selected-day':''} hour-column relative border-l border-line ${day===today?'bg-[#fafbff]':''}`} style={{height:to-from}}
                onDragOver={e=>e.preventDefault()} onDrop={e=>{
                  e.preventDefault();
                  const id=e.dataTransfer.getData('text/plain');
                  const rect=e.currentTarget.getBoundingClientRect();
                  moveSlot(id,day,Math.round((from+e.clientY-rect.top)/5)*5);
                }}>
                {fixedFor(data,day).filter(f=>f.end>from&&f.start<to).map((f,i)=><div key={f.id+i} className="fixed-block absolute left-1 right-1 rounded-md px-1.5 py-1 text-[9px] text-[#6b6879] overflow-hidden" style={{top:Math.max(f.start-from,0),height:Math.min(f.end,to)-Math.max(f.start,from)}}>{f.title}</div>)}
                {visible.filter(s=>s.day===day).map(s=>{
                  const c=courseOf(s),task=taskOf(s);
                  return <button type="button" key={s.id} draggable={s.status==='PLANNED'&&!s.pinned&&activeSlot?.id!==s.id} onDragStart={e=>e.dataTransfer.setData('text/plain',s.id)}
                    onClick={()=>setModal({type:'slot',id:s.id})}
                    aria-label={`${task.title}, ${hm(s.start)}, ${s.dur}분, ${STATUS[s.status]}`}
                    className={`schedule-block ${s.status==='DONE'?'schedule-complete':''} ${s.kind==='review'?'schedule-review':''} absolute left-1 right-1 overflow-hidden rounded-md border-l-[3px] px-1.5 text-left hover:brightness-[.97] ${s.dur<45?'flex items-center gap-1.5':'py-1'} ${s.kind==='review'?'border-dashed':''}`}
                    style={{top:s.start-from,height:Math.max(s.dur-2,27),background:c.bg,borderColor:c.color,color:c.text}}>
                    <div className="flex items-center gap-1 text-[9px] opacity-90"><span className="tabular-nums">{hm(s.start)}</span>{s.pinned&&<Lock className="w-2.5 h-2.5" aria-hidden="true"/>}{s.status==='DONE'&&<Check className="ml-auto w-3 h-3" aria-hidden="true"/>}{s.kind==='review'&&<RefreshCw className="ml-auto w-2.5 h-2.5" aria-hidden="true"/>}</div>
                    <div className={`truncate text-[10px] font-medium ${s.dur<45?'min-w-0 flex-1':'mt-0.5'} ${s.status==='DONE'?'opacity-75':''}`}>{s.kind==='review'?'복습 · ':''}{task.title}</div>
                  </button>;
                })}
                {day===today&&currentMinute(today)>=from&&currentMinute(today)<=to&&<div className="absolute z-10 left-0 right-0 border-t border-[#c86b70] pointer-events-none" style={{top:currentMinute(today)-from}}><span className="absolute -top-[3px] -left-0.5 h-1.5 w-1.5 rounded-full bg-[#c86b70]"/></div>}
              </div>)}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3">
            {data.curricula.filter(c=>!c.archived).map(c=><span key={c.id} className="flex min-w-0 max-w-full items-center gap-1.5 text-[10px] text-muted"><span className="w-1.5 h-1.5 shrink-0 rounded-full" style={{background:c.color}}/><span className="truncate">{c.name}</span></span>)}
            <span className="ml-auto hidden lg:inline text-[10px] text-muted">일정을 눌러 기록 · 끌어서 이동</span>
          </div>
        </section>;
      });

      const RightPanel=useStable(function RightPanel(){
        const todayDone=todaySlots.filter(s=>s.status==='DONE').length;
        return <aside className="space-y-4">
          <section className="rounded-xl border border-line bg-white p-4 shadow-panel">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-sm">오늘의 할 일</h2><span className="text-[10px] text-muted">{shortDate(today)}</span></div>
            <div className="mt-4 flex items-center justify-between text-xs"><span className="text-muted">차근차근, 하나씩</span><span className="font-medium text-brand">{todayDone}<span className="text-muted"> / {todaySlots.length}</span></span></div>
            <div className="h-1.5 rounded-full bg-[#eef2f6] mt-2 overflow-hidden"><div className="h-full bg-brand rounded-full" style={{width:`${todaySlots.length?todayDone/todaySlots.length*100:0}%`}}/></div>
            <div className="mt-3 divide-y divide-line">
              {todaySlots.map(s=><div key={s.id} className="flex gap-2.5 py-3">
                <button type="button" aria-label={`${taskOf(s)?.title} 결과 기록`} onClick={()=>setModal({type:'slot',id:s.id})} className={`shrink-0 w-[17px] h-[17px] mt-0.5 rounded border flex items-center justify-center ${s.status==='DONE'?'bg-brand border-brand text-white':'border-[#d7d3e1] hover:border-brand'}`}>{s.status==='DONE'&&<Check className="h-3 w-3" aria-hidden="true"/>}</button>
                <button type="button" onClick={()=>setModal({type:'slot',id:s.id})} className="text-left min-w-0 flex-1">
                  <div className={`text-xs leading-5 ${s.status==='DONE'?'line-through text-muted':'font-medium'}`}>{s.kind==='review'?'복습 · ':''}{taskOf(s)?.title}</div>
                  <div className="mt-1 text-[10px] text-muted">{hm(s.start)} · {s.dur}분 <span className="mx-1">·</span>{STATUS[s.status]}</div>
                  <div className="flex items-center gap-1 mt-1 text-[10px]" style={{color:courseOf(s).text}}><span className="w-1 h-1 rounded-full" style={{background:courseOf(s).color}}/>{courseOf(s).name}</div>
                </button>
              </div>)}
              {!todaySlots.length&&<p className="text-xs text-muted py-5 leading-6">오늘 배치된 학습이 없어요.<br/>학습을 추가하거나 편안히 쉬어 가세요.</p>}
            </div>
            <button type="button" onClick={()=>setModal({type:'task'})} className="mt-2 flex items-center justify-center gap-1.5 py-2 text-xs w-full rounded-lg border border-dashed border-[#ddd8e9] text-muted hover:bg-paper"><Plus className="h-3.5 w-3.5" aria-hidden="true"/>학습 추가</button>
          </section>

          <section className="rounded-xl border border-[#d1fae5] bg-[#eef2ff] p-4">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold flex items-center gap-2 text-[#4338ca]"><Layers className="h-4 w-4" aria-hidden="true"/>모은 휴식</h2><button type="button" className="text-muted hover:text-brand" aria-label="모은 휴식 내역 보기" onClick={()=>setModal({type:'ledger'})}><ChevronRight className="h-4 w-4" aria-hidden="true"/></button></div>
            <div className="mt-4 flex items-end gap-1"><span className="text-[28px] font-semibold leading-tight text-[#4338ca] tabular-nums">{Math.floor(data.save/30)}</span><span className="pb-1 text-xs text-[#4338ca]">장</span><span className="ml-auto pb-1 text-[10px] text-muted">잔여 {data.save%30}분 / 30분</span></div>
            <div className="grid grid-cols-8 gap-1.5 mt-3">{Array.from({length:8},(_,i)=><div key={i} className={`h-2 rounded-sm ${i<Math.floor(data.save/30)?'bg-[#10b981]':'bg-[#d1fae5]'}`}/>)}</div>
            <p className="mt-3 text-[11px] text-muted leading-5">학습을 끝까지 하면 10분씩 모여요.<br/>30분이 모이면 쉬는 날이나 못 한 날에 써요.</p>
            <button type="button" onClick={()=>setModal({type:'rest'})} className="mt-3 bg-white border border-[#c7d2fe] text-[#4338ca] text-xs rounded-lg py-2 w-full hover:bg-[#f5f7ff]">공식 휴식일 지정하기</button>
          </section>

          <section className="rounded-xl border border-line bg-white p-4">
            <h2 className="text-sm font-semibold">커리큘럼 진도</h2>
            <div className="mt-4 space-y-4">
              {data.curricula.filter(c=>!c.archived).map(c=>{
                const tasks=data.tasks.filter(t=>t.cur===c.id&&!t.archived),ids=tasks.map(t=>t.id),total=tasks.reduce((a,t)=>a+t.total,0);
                const completed=data.slots.filter(s=>ids.includes(s.task)&&s.kind==='study').reduce((a,s)=>a+(s.actual||0),0);
                const p=total?Math.round(completed/total*100):0;
                return <div key={c.id}><div className="flex justify-between gap-2 text-[11px]"><span className="truncate text-muted">{c.name}</span><span className="font-medium tabular-nums">{p}%</span></div><div className="mt-2 h-1 rounded-full bg-paper"><div className="h-full rounded-full" style={{width:`${p}%`,background:c.color}}/></div></div>;
              })}
              {!data.curricula.some(c=>!c.archived)&&<p className="text-xs text-muted">첫 커리큘럼을 추가해 주세요.</p>}
            </div>
          </section>
        </aside>;
      });

      const BoardView=useStable(function BoardView(){
        return <section aria-label="요일별 학습 보드" className="studio-board grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {days.map(day=>{
            const slots=weekly.filter(s=>s.day===day&&shown(s)).sort((a,b)=>a.start-b.start);
            return <section key={day} className={`border rounded-xl overflow-hidden bg-white ${day===today?'border-[#c7d2fe]':'border-line'}`}>
              <div className={`p-4 border-b border-line flex items-center justify-between ${day===today?'bg-[#eef2ff]':''}`}><h2 className="text-sm font-semibold">{DAY_NAMES[dayIndex(day)]}요일 <span className="text-xs text-muted font-normal ml-1">{shortDate(day)}</span></h2>{day===today&&<span className="text-[10px] text-brand">오늘</span>}</div>
              <div className="p-3 space-y-2">
                {slots.map(s=><button type="button" key={s.id} onClick={()=>setModal({type:'slot',id:s.id})} className="w-full rounded-lg border border-line p-3 text-left hover:bg-paper" style={{borderLeft:`3px solid ${courseOf(s).color}`}}>
                  <div className="flex justify-between gap-2 text-[10px] text-muted"><span>{hm(s.start)} · {s.dur}분</span><span className={`studio-status status-${s.status.toLowerCase()}`}>{STATUS[s.status]}</span></div>
                  <div className="mt-2 text-xs font-medium flex items-center gap-1.5">{s.status==='DONE'&&<CheckCircle className="w-3.5 h-3.5 text-brand" aria-hidden="true"/>}{s.kind==='review'?'복습 · ':''}{taskOf(s)?.title}{partOf(data,s)&&` (${partOf(data,s)})`}</div>
                  <div className="mt-2 text-[10px] text-muted">{courseOf(s).name}{s.pinned?' · 시간 고정':''}</div>
                </button>)}
                {!slots.length&&<div className="px-3 py-8 text-center text-xs text-muted">{data.rest[day]?'가볍게 쉬어 가는 날이에요.':'아직 배치된 학습이 없어요.'}</div>}
                <button type="button" onClick={()=>setModal({type:'task',day})} className="w-full text-xs text-muted py-2 flex items-center justify-center gap-1 hover:text-brand"><Plus className="w-3.5 h-3.5" aria-hidden="true"/>학습 추가</button>
              </div>
            </section>;
          })}
        </section>;
      });

      const PlanView=useStable(function PlanView(){
        return <div>
          <div className="flex gap-5 border-b border-line mb-5" role="tablist" aria-label="계획 설정 구분">
            {[['curricula','커리큘럼 관리'],['availability','시간·고정 일정']].map(([id,label])=><button key={id} type="button" role="tab" aria-selected={settingsTab===id} onClick={()=>setSettingsTab(id)} className={`pb-3 text-sm border-b-2 ${settingsTab===id?'text-brand border-brand font-medium':'text-muted border-transparent hover:text-ink'}`}>{label}</button>)}
          </div>
          {settingsTab==='curricula'?<div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3"><p className="text-xs text-muted">단원별 학습을 만들고, 목표일까지 차근차근 진행하세요.</p><Button primary icon={Plus} onClick={()=>setModal({type:'curriculum'})}>커리큘럼 추가</Button></div>
            {data.curricula.filter(c=>!c.archived).map(c=>{
              const tasks=data.tasks.filter(t=>t.cur===c.id&&!t.archived).sort((a,b)=>a.position-b.position),total=tasks.reduce((a,t)=>a+t.total,0);
              return <section key={c.id} className="bg-white border border-line rounded-xl p-5">
                <div className="flex items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-semibold"><span className="w-2 h-2 rounded-full" style={{background:c.color}}/>{c.name}</h2><p className="mt-2 text-xs text-muted">목표 {shortDate(c.end)} · 총 {nf(total)}분 · 기본 단원</p></div><div className="flex"><IconButton icon={Edit} label={`${c.name} 수정`} onClick={()=>setModal({type:'curriculum',edit:c})}/><IconButton icon={Trash2} label={`${c.name} 삭제`} onClick={()=>setModal({type:'deleteCourse',id:c.id})}/></div></div>
                {lateMessage(data,c.id)&&<p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-[#fffbeb] p-3 text-xs leading-5 text-[#7a4c12]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>{lateMessage(data,c.id)}</p>}
                <div className="divide-y divide-line mt-4">
                  {tasks.map((t,i)=><div key={t.id} className="flex items-center gap-3 py-3">{tasks.length>1?<div className="flex shrink-0 flex-col">{[[-1,'위로'],[1,'아래로']].map(([by,label])=><button key={by} type="button" aria-label={`${t.title} ${label} 옮기기`} disabled={i+by<0||i+by>=tasks.length} onClick={()=>mutate(d=>{moveTask(d,t.id,by);d.slots=calculatePlan(d).slots;},'순서를 바꾸고 남은 일정을 새 순서로 맞췄어요.')} className="grid h-7 w-9 place-items-center rounded-md text-muted hover:bg-paper disabled:opacity-25"><ChevronDown className={`h-4 w-4 ${by<0?'rotate-180':''}`} aria-hidden="true"/></button>)}</div>:<div className="w-8 h-8 rounded-lg bg-paper flex items-center justify-center text-muted"><List className="w-4 h-4" aria-hidden="true"/></div>}<div className="min-w-0 flex-1"><div className="text-xs font-medium">{t.title}</div><div className="mt-1 text-[10px] text-muted">총 {t.total}분 · 한 번에 {t.chunk}분 · 미배치 {remaining(data,t.id)}분{t.pre?` · 선행: ${data.tasks.find(x=>x.id===t.pre)?.title||'없음'}`:''}</div></div><IconButton icon={Calendar} label={`${t.title} 배치`} onClick={()=>mutate(d=>{const left=remaining(d,t.id),dur=blockSize(left,t.chunk);if(dur<10)throw new Error('배치할 미배치 분량이 없어요.');if(!place(d,t.id,dur,today,{left}))throw new Error('가능한 빈 시간을 찾지 못했어요.');},'다음 빈 시간에 배치했어요.')}/><IconButton icon={Edit} label={`${t.title} 수정`} onClick={()=>setModal({type:'task',edit:t})}/><IconButton icon={Trash2} label={`${t.title} 삭제`} onClick={()=>setModal({type:'deleteTask',id:t.id})}/></div>)}
                  {!tasks.length&&<p className="py-4 text-xs text-muted">학습을 추가하면 시간표에 자동으로 배치돼요.</p>}
                </div>
                <button type="button" className="text-xs text-brand mt-3 flex items-center gap-1 hover:underline" onClick={()=>setModal({type:'task',cur:c.id})}><Plus className="w-3.5 h-3.5" aria-hidden="true"/>학습 추가</button>
              </section>;
            })}
            {!data.curricula.some(c=>!c.archived)&&<EmptyState title="첫 학습 계획을 만들어 보세요" text="커리큘럼을 추가한 뒤 학습 분량을 입력하면 시간을 나누어 배치해 드려요." action="커리큘럼 추가" onClick={()=>setModal({type:'curriculum'})}/>}
          </div>:<div className="grid lg:grid-cols-2 gap-5">
            <SettingsForm key={JSON.stringify(data.settings)}/>
            <section className="bg-white border border-line rounded-xl p-5 self-start">
              <div className="flex items-center justify-between"><h2 className="font-semibold">고정 일정</h2><Button icon={Plus} onClick={()=>setModal({type:'fixed'})}>추가</Button></div>
              <p className="mt-2 text-xs text-muted leading-6">수업·식사·운동 시간은 학습 배치에서 제외해요.<br/>종료가 시작보다 이르면 자정을 넘는 일정으로 처리해요.</p>
              <div className="mt-4 divide-y divide-line">{data.fixed.map(f=><div key={f.id} className="py-4 flex justify-between items-center"><div><div className="text-xs font-medium">{f.title}</div><div className="mt-1 text-[10px] text-muted">{f.days.map(d=>DAY_NAMES[d]).join('·')} · {hm(f.start)}–{hm(f.end)}</div></div><div className="flex"><IconButton icon={Edit} label={`${f.title} 수정`} onClick={()=>setModal({type:'fixed',edit:f})}/><IconButton icon={Trash2} label={`${f.title} 삭제`} onClick={()=>setModal({type:'deleteFixed',id:f.id})}/></div></div>)}</div>
              <div className="border-t border-line mt-4 pt-5"><h3 className="text-xs font-semibold">공식 휴식일</h3>{Object.entries(data.rest).map(([day,cost])=><div key={day} className="flex justify-between items-center py-3 text-xs"><span>{shortDate(day)} · {cost}분 사용</span>{day>=today&&<button type="button" className="text-brand hover:underline" onClick={()=>mutate(d=>{ledger(d,'휴식일 취소',Math.min(cost,240-d.save));delete d.rest[day];},'휴식일을 취소하고 모은 휴식을 돌려드렸어요.')}>취소</button>}</div>)}<Button className="mt-3 w-full" onClick={()=>setModal({type:'rest'})}>휴식일 지정</Button></div>
            </section>
          </div>}
        </div>;
      });

      const SettingsForm=useStable(function SettingsForm(){
        function submit(e){
          e.preventDefault();const f=new FormData(e.currentTarget);
          const settings={cap:+f.get('cap'),weekend:+f.get('weekend'),start:minutes(f.get('start')),end:minutes(f.get('end')),break:+f.get('break'),max:+f.get('max'),days:Array.from({length:7},(_,i)=>+f.get('day'+i)||0)};
          if(settings.end-settings.start<60){notify('학습 가능 시간을 1시간 이상으로 설정해 주세요.',true);return;}
          mutate(d=>{d.settings={...d.settings,...settings};},'설정을 저장했어요. 자동 배치를 눌러 변경안을 확인해 주세요.');
        }
        return <form onSubmit={submit} className="bg-white border border-line rounded-xl p-5 space-y-4">
          <h2 className="font-semibold">학습 가능 시간</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="평일 상한 (분)" id="set-cap"><input id="set-cap" name="cap" type="number" min="30" max="900" step="5" required defaultValue={data.settings.cap} className={inputClass}/></Field>
            <Field label="주말 상한 (분)" id="set-weekend"><input id="set-weekend" name="weekend" type="number" min="30" max="900" step="5" required defaultValue={data.settings.weekend} className={inputClass}/></Field>
            <Field label="시작" id="set-start"><input id="set-start" name="start" type="time" min="06:00" max="23:00" required defaultValue={hm(data.settings.start)} className={inputClass}/></Field>
            <Field label="종료" id="set-end"><input id="set-end" name="end" type="time" min="07:00" max="23:59" required defaultValue={hm(data.settings.end)} className={inputClass}/></Field>
            <Field label="슬롯 간 휴식 (분)" id="set-break"><input id="set-break" name="break" type="number" min="0" max="60" step="5" required defaultValue={data.settings.break} className={inputClass}/></Field>
            <Field label="한 슬롯 최대 (분)" id="set-max"><input id="set-max" name="max" type="number" min="10" max="240" step="5" required defaultValue={data.settings.max} className={inputClass}/></Field>
          </div>
          <fieldset><legend className="text-xs font-medium mb-2">요일별 상한 (선택)</legend><p className="text-[10px] text-muted mb-3">비워 두면 평일·주말 상한을 사용해요.</p><div className="grid grid-cols-4 sm:grid-cols-7 gap-2">{[1,2,3,4,5,6,0].map(i=><label key={i} className="text-center text-[10px] text-muted">{DAY_NAMES[i]}<input type="number" name={'day'+i} min="30" max="900" step="5" aria-label={`${DAY_NAMES[i]}요일 상한 분`} defaultValue={data.settings.days[i]||''} className="w-full border border-line rounded-md py-2 text-center mt-1 text-xs text-ink"/></label>)}</div></fieldset>
          <button type="submit" className="w-full bg-brand hover:bg-[#4338ca] rounded-lg py-2.5 text-white text-xs font-medium">설정 저장</button>
        </form>;
      });

      const StatsView=useStable(function StatsView(){
        const rows=days.map(day=>({day,planned:weekly.filter(s=>s.day===day).reduce((a,s)=>a+s.dur,0),done:weekly.filter(s=>s.day===day).reduce((a,s)=>a+(s.actual||0),0)}));
        const max=Math.max(120,...rows.map(r=>r.planned));
        return <div className="studio-stats space-y-5">
          <div className="grid lg:grid-cols-[1fr_280px] gap-5">
            <section className="rounded-xl border border-line bg-white p-5">
              <div className="flex justify-between items-center"><h2 className="font-semibold">요일별 학습 시간</h2><div className="flex gap-3 text-[10px] text-muted"><span className="flex items-center gap-1"><i className="w-2 h-2 bg-[#e2e8f0] rounded-sm"/>예정</span><span className="flex items-center gap-1"><i className="w-2 h-2 bg-brand rounded-sm"/>완료</span></div></div>
              <div className="mt-6 h-56 flex gap-1 sm:gap-6 items-end border-b border-line px-2" role="img" aria-label={rows.map(r=>`${DAY_NAMES[dayIndex(r.day)]}요일 예정 ${r.planned}분, 완료 ${r.done}분`).join('. ')}>
                {rows.map(r=><div key={r.day} className="relative h-full flex-1 flex items-end justify-center gap-1">
                  <div className="w-3 sm:w-7 bg-[#e2e8f0] rounded-t" style={{height:`${r.planned/max*88}%`}}/>
                  <div className="w-3 sm:w-7 bg-brand rounded-t relative" style={{height:`${Math.max(r.done/max*88,r.done?2:0)}%`}}>{r.done>0&&<span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] text-muted">{r.done}</span>}</div>
                </div>)}
              </div>
              <div className="flex gap-1 sm:gap-6 px-2 pt-3">{rows.map(r=><div key={r.day} className="flex-1 text-center text-xs text-muted">{DAY_NAMES[dayIndex(r.day)]}</div>)}</div>
              <p className="mt-4 text-[10px] text-muted">단위: 분 · 복습을 포함한 실제 완료 분량 기준</p>
            </section>
            <section className="rounded-xl bg-white border border-line p-5 text-center">
              <h2 className="font-semibold text-left">{weekName} 달성률</h2>
              <div className="relative w-36 h-36 mx-auto mt-6"><svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true"><circle cx="60" cy="60" r="49" fill="none" stroke="#e2e8f0" strokeWidth="9"/><circle cx="60" cy="60" r="49" fill="none" stroke="#4f46e5" strokeWidth="9" strokeLinecap="round" strokeDasharray="307.88" strokeDashoffset={307.88*(1-Math.min(percent,100)/100)}/></svg><div className="absolute inset-0 grid place-content-center"><span className="text-[28px] font-semibold tabular-nums">{percent}%</span><span className="text-[10px] text-muted mt-1">조금씩 쌓이는 변화</span></div></div>
              <p className="text-xs text-muted mt-5">완료 {nf(actual)} / 예정 {nf(planned)}분</p>
            </section>
          </div>
          <section className="bg-white border border-line rounded-xl overflow-hidden">
            <h2 className="p-5 font-semibold">커리큘럼별 학습 현황</h2>
            <div className="divide-y divide-line">{data.curricula.filter(c=>!c.archived).map(c=>{
              const ids=data.tasks.filter(t=>t.cur===c.id&&!t.archived).map(t=>t.id),sl=weekly.filter(s=>ids.includes(s.task));
              return <div key={c.id} className="px-5 py-4 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_110px_110px_110px] gap-3 text-xs items-center"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{background:c.color}}/>{c.name}</span><span className="text-right tabular-nums text-muted hidden sm:block">예정 {nf(sl.reduce((a,s)=>a+s.dur,0))}분</span><span className="text-right tabular-nums">완료 {nf(sl.reduce((a,s)=>a+(s.actual||0),0))}분</span><span className="text-right text-muted hidden sm:block">{shortDate(c.end)} 목표</span></div>;
            })}</div>
          </section>
        </div>;
      });
      const EmptyState=useStable(function EmptyState({title,text,action,onClick}){
        return <div className="studio-empty rounded-xl border border-dashed border-line bg-white py-12 px-5 text-center"><PlannerAccent className="empty-art"/><h2 className="font-semibold">{title}</h2><p className="text-xs text-muted mt-2 mb-5">{text}</p><Button primary onClick={onClick}>{action}</Button></div>;
      });

      const EntityForm=useStable(function EntityForm({type,edit,cur,day}){
        const [error,setError]=useState('');
        const errorRef=useRef(null);
        const isCourse=type==='curriculum',isFixed=type==='fixed';
        const [loading,setLoading]=useState(false);
        const [note,setNote]=useState('');
        const [ownKey,setOwnKey]=useState(()=>{try{return localStorage.getItem(GEMINI_KEY)||'';}catch(e){return '';}});
        const keepKey=value=>{setOwnKey(value);try{value.trim()?localStorage.setItem(GEMINI_KEY,value.trim()):localStorage.removeItem(GEMINI_KEY);}catch(e){}};
        async function loadVideo(form){
          const link=form.elements.video.value.trim();
          if(!hasLink(link))return setError('유튜브 영상이나 재생목록 주소를 넣어 주세요.');
          if(!localStorage.getItem(TOKEN))return setError('링크 불러오기는 로그인한 뒤에 쓸 수 있어요. 챕터 목록을 단원 목록에 붙여 넣어도 돼요.');
          const end=form.elements.end.value;
          if(!isDay(end)||end<today||end>LAST_DAY)return setError('먼저 언제까지 끝낼지 목표일을 골라 주세요.');
          if(ownKey.trim()&&!/^[A-Za-z0-9._-]{20,200}$/.test(ownKey.trim()))return setError('Gemini 키 모양이 아니에요. 다시 복사해 주세요.');
          setError('');setNote('');setLoading(true);
          // 목표일까지 실제로 낼 수 있는 시간을 요일별 상한과 쉬는 날로 센다.
          const settings=form.elements.cap?{...data.settings,cap:+form.elements.cap.value,weekend:+form.elements.weekend.value}:data.settings;
          let days=0,available=0;
          for(let day=today;day<=end&&days<1100;day=addDays(day,1)){days++;available+=capacity({...data,settings},day);}
          const fill=(lines,title)=>{form.elements.units.value=lines.join('\n');if(!form.elements.title.value.trim())form.elements.title.value=title.slice(0,60);};
          try{
            const made=await fetch('/api/v1/curriculum/draft',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json',...(ownKey.trim()?{'X-Gemini-Key':ownKey.trim()}:{})},body:JSON.stringify({url:link,days,minutes:Math.max(10,available)})});
            const plan=await made.json().catch(()=>({}));
            if(made.ok){fill(planLines(plan),plan.title);setNote(planSummary(plan,days,available));}
            else{
              // AI를 못 쓰면 챕터·영상 길이로 날짜만 나눈다.
              const r=await fetch('/api/v1/youtube?url='+encodeURIComponent(link),{headers:authHeaders()});
              const b=await r.json().catch(()=>({}));
              if(!r.ok)throw new Error(made.status===503?b.message:plan.message||b.message||'링크를 읽지 못했어요.');
              fill(unitLines(b),b.title);
              setNote((plan.message||'AI 커리큘럼을 만들지 못했어요.')+' 지금은 영상 길이대로 나누기만 했어요.');
            }
          }catch(err){setError(err.message||'링크를 읽지 못했어요.');}
          setLoading(false);
        }
        function submit(e){
          e.preventDefault();
          const form=e.currentTarget,f=new FormData(form);
          const fail=(message,name)=>{setError(message);form.elements[name]?.focus();};
          const title=(f.get('title')||'').trim();
          if(!title)return fail('이름을 입력해 주세요.','title');
          if(isCourse&&(!isDay(f.get('end'))||f.get('end')>LAST_DAY))return fail('목표일을 다시 골라 주세요. 연도는 네 자리예요.','end');
          if(!isCourse&&!isFixed){
            const url=(f.get('url')||'').trim();
            if(url){try{if(new URL(url).protocol!=='https:')throw 0;}catch(e){return fail('자료 링크는 https://로 시작하는 주소를 입력해 주세요.','url');}}
            const pre=f.get('pre')||'';
            let node=pre,seen=new Set();
            while(node){
              if(node===edit?.id||seen.has(node))return fail('선행 학습이 서로 순환하지 않도록 선택해 주세요.','pre');
              seen.add(node);node=data.tasks.find(t=>t.id===node)?.pre;
            }
            if(edit&&+f.get('total')<edit.total-remaining(data,edit.id))return fail('총 분량은 이미 배치·기록한 분량보다 작을 수 없어요.','total');
          }
          if(isFixed&&!f.getAll('days').length)return fail('고정 일정의 요일을 하나 이상 선택해 주세요.','title');
          if(isFixed&&f.get('start')===f.get('end'))return fail('시작과 종료 시간을 다르게 입력해 주세요.','end');
          let unitText=isCourse&&!edit?String(f.get('units')||''):'';
          if(hasLink(unitText))return fail('링크는 위의 ‘유튜브 링크’ 칸에 넣고 ‘커리큘럼 짜기’를 눌러 주세요.','units');
          const marks=chapters(unitText);
          if(marks.length)unitText=fromChapters(marks).join('\n');
          const link=isCourse&&!edit?String(f.get('video')||'').trim():'';
          if(link&&!unitText.trim())return fail('‘커리큘럼 짜기’를 눌러 단원을 먼저 만들어 주세요.','video');
          const videoUrl=link.startsWith('https://')&&hasLink(link)?link:'';
          const units=isCourse&&!edit?parseUnits(unitText,+f.get('unitTotal')||60):[];
          const wrong=units.find(u=>u.wrong);
          if(wrong)return fail(wrong.wrong==='over'?`‘${wrong.title}’은 너무 길어요. 한 단원은 3,000분(50시간)까지예요. 단원을 나누어 적어 주세요.`:`‘${wrong.title}’의 시간이 0분이에요. 10분 이상으로 적거나 시간을 빼 주세요.`,'units');
          let result='';
          mutate(d=>{
            if(isCourse){
              const item={id:edit?.id||uid(),name:title,end:f.get('end'),...(edit?{color:edit.color,bg:edit.bg,text:edit.text}:COLORS[d.curricula.length%COLORS.length])};
              if(edit)d.curricula=d.curricula.map(c=>c.id===edit.id?item:c);else d.curricula.push(item);
              let pre='';
              units.forEach(u=>{
                const unit={id:uid(),title:u.title,cur:item.id,total:u.total,chunk:Math.min(30,u.total),url:videoUrl,pre:f.get('ordered')?pre:'',position:d.tasks.length};
                d.tasks.push(unit);pre=unit.id;
              });
              if(!edit){
                if(f.get('cap')){d.settings.cap=+f.get('cap');d.settings.weekend=+f.get('weekend');}
                if(!f.get('even'))d.settings.fast=[...(d.settings.fast||[]),item.id];
                placeCourse(d,item.id,today);
                if(yieldFor(d,item.id))result='목표일이 가까워서 다른 과목의 일정을 뒤로 옮기고 넣었어요.';
              }
              result=lateMessage(d,item.id)||result;
            }else if(isFixed){
              const item={id:edit?.id||uid(),title,days:f.getAll('days').map(Number),start:minutes(f.get('start')),end:minutes(f.get('end'))};
              if(edit)d.fixed=d.fixed.map(x=>x.id===edit.id?item:x);else d.fixed.push(item);
            }else{
              const item={id:edit?.id||uid(),title,cur:f.get('cur'),total:+f.get('total'),chunk:+f.get('chunk'),url:(f.get('url')||'').trim(),pre:f.get('pre')||'',position:edit?.position??d.tasks.length};
              if(edit)d.tasks=d.tasks.map(t=>t.id===edit.id?item:t);
              else{
                d.tasks.push(item);
                // 요일을 골라 넣은 게 아니면 그 과목의 목표일까지 나누어 놓는다.
                if(day)placeAll(d,item.id,day);else placeCourse(d,item.cur,today);
                result=lateMessage(d,item.cur);
              }
            }
          },()=>isFixed?'고정 일정을 저장했어요. 기존 일정과의 겹침을 확인해 주세요.':result||(edit?'변경 내용을 저장했어요.':units.length?`단원 ${units.length}개를 ${f.get('even')?'목표일까지 고르게':'앞에서부터'} 배치했어요.`:isCourse?'커리큘럼을 만들었어요. 이제 학습을 추가해 주세요.':'새 계획을 추가했어요.'));
        }
        if(!isCourse&&!isFixed&&!data.curricula.some(c=>!c.archived))return <EmptyState title="커리큘럼을 먼저 만들어 주세요" text="학습이 속할 커리큘럼이 필요해요." action="커리큘럼 만들기" onClick={()=>setModal({type:'curriculum'})}/>;
        return <form onSubmit={submit} className="space-y-4">
          <Field label={isCourse?'커리큘럼 이름':isFixed?'고정 일정 이름':'학습 이름'} id="entity-title"><input id="entity-title" name="title" maxLength="60" required defaultValue={edit?.name||edit?.title||''} className={inputClass}/></Field>
          {isCourse&&<Field label="목표일 (언제까지 끝낼까요?)" id="entity-end"><input id="entity-end" name="end" type="date" max={LAST_DAY} required min={edit?undefined:today} defaultValue={edit?.end||addDays(today,30)} className={inputClass}/></Field>}
          {isCourse&&!edit&&<>
            <Field label="유튜브 링크 (선택)" id="entity-video" hint="목표일을 고른 뒤 강의 주소를 넣고 누르면, 강의 내용에 맞춰 단계·실습·확인을 짜고 그날까지 나눠요."><div className="flex gap-2 [&>button]:shrink-0 [&>button]:whitespace-nowrap"><input id="entity-video" name="video" type="url" placeholder="https://youtu.be/..." className={inputClass}/><Button type="button" disabled={loading} onClick={e=>loadVideo(e.currentTarget.form)}>{loading?'짜는 중…':'커리큘럼 짜기'}</Button></div></Field>
            {loading&&<p role="status" className="text-xs leading-5 text-muted">AI가 강의를 보고 있어요. 긴 강의는 몇 분 걸릴 수 있어요. 창을 닫지 마세요.</p>}
            <details className="rounded-lg border border-line p-3 text-xs leading-5"><summary className="cursor-pointer">내 Gemini 키 쓰기 (선택){ownKey?' · 사용 중':''}</summary>
              <p className="my-2 text-muted">비워 두면 기본 키를 써요. 넣으면 내 사용량에서 차감돼요. 키는 이 브라우저에만 남고(로그아웃하면 지워져요), 요청할 때만 서버를 거쳐 Google로 보내요.</p>
              <input type="password" autoComplete="off" aria-label="내 Gemini API 키" value={ownKey} onChange={e=>keepKey(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}} placeholder="API 키 붙여 넣기" className={inputClass}/>
              <p className="mt-2"><a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">키 발급받기</a> — Google 로그인 → API 키 만들기 → 키 복사</p>
            </details>
            {note&&<p role="status" className="whitespace-pre-line rounded-lg border border-line bg-paper p-3 text-xs leading-5">{note}</p>}
            <Field label="단원 목록 (선택)" id="entity-units" hint="한 줄에 하나씩 적으면 한꺼번에 배치해요. 뒤에 90분, 2시간처럼 적으면 그 시간을 써요."><textarea id="entity-units" name="units" rows="5" placeholder={'1장 함수 90분\n2장 극한 2시간\n3장 미분'} className={inputClass}/></Field>
            <Field label="시간을 안 적은 단원은 (분)" id="entity-unit-total"><input id="entity-unit-total" name="unitTotal" type="number" min="10" max="3000" step="5" defaultValue="60" className={inputClass}/></Field>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="ordered" defaultChecked/>적은 순서대로 배우기</label>
            <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" name="even" className="mt-1" defaultChecked/><span>목표일까지 고르게 나누기 (급하면 끄세요)<span className="block text-muted">끄면 하루 상한까지 채워서 되도록 빨리 끝내요.</span></span></label>
            {!data.curricula.length?<fieldset><legend className="mb-2 text-[13px] font-medium">하루에 얼마나 공부할 수 있나요?</legend><div className="grid grid-cols-2 gap-3">
              <Field label="평일 (분)" id="entity-cap"><input id="entity-cap" name="cap" type="number" min="30" max="900" step="5" required defaultValue={data.settings.cap} className={inputClass}/></Field>
              <Field label="주말 (분)" id="entity-weekend"><input id="entity-weekend" name="weekend" type="number" min="30" max="900" step="5" required defaultValue={data.settings.weekend} className={inputClass}/></Field>
            </div><p className="mt-1.5 text-xs text-muted">나중에 계획 → 시간·고정 일정에서 바꿀 수 있어요.</p></fieldset>
            :<p className="text-xs text-muted">하루 상한은 평일 {data.settings.cap}분, 주말 {data.settings.weekend}분이에요. 계획 → 시간·고정 일정에서 바꿔요.</p>}
          </>}
          {isFixed&&<>
            <fieldset><legend className="text-xs font-medium mb-3">반복 요일</legend><div className="flex flex-wrap gap-3">{[1,2,3,4,5,6,0].map(i=><label key={i} className="flex items-center gap-1.5 text-xs"><input name="days" type="checkbox" value={i} defaultChecked={edit?.days.includes(i)}/>{DAY_NAMES[i]}</label>)}</div></fieldset>
            <div className="grid grid-cols-2 gap-3"><Field label="시작" id="fixed-start"><input id="fixed-start" name="start" type="time" required defaultValue={edit?hm(edit.start):'12:00'} className={inputClass}/></Field><Field label="종료" id="fixed-end"><input id="fixed-end" name="end" type="time" required defaultValue={edit?hm(edit.end):'13:00'} className={inputClass}/></Field></div>
          </>}
          {!isCourse&&!isFixed&&<>
            <Field label="커리큘럼" id="task-cur"><select id="task-cur" name="cur" defaultValue={edit?.cur||cur||data.curricula.find(c=>!c.archived)?.id} className={inputClass}>{data.curricula.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="총 분량 (분)" id="task-total"><input id="task-total" name="total" type="number" required min="10" max="3000" step="5" defaultValue={edit?.total||120} className={inputClass}/></Field><Field label="한 번에 (분)" id="task-chunk"><input id="task-chunk" name="chunk" type="number" required min="10" max="240" step="5" defaultValue={edit?.chunk||30} className={inputClass}/></Field></div>
            <Field label="자료 링크 (선택)" id="task-url" hint="HTTPS 주소만 지원하며 새 창으로 열립니다."><input id="task-url" name="url" type="url" defaultValue={edit?.url||''} className={inputClass}/></Field>
            <Field label="먼저 끝낼 학습 (선택)" id="task-pre"><select id="task-pre" name="pre" defaultValue={edit?.pre||''} className={inputClass}><option value="">없음</option>{data.tasks.filter(t=>t.id!==edit?.id&&!t.archived).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></Field>
          </>}
          {error&&<p ref={errorRef} role="alert" className="sticky bottom-0 z-10 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800">{error}</p>}
          <button type="submit" className="w-full rounded-lg bg-brand hover:bg-[#4338ca] text-white font-medium py-3 text-sm">{edit?'변경 내용 저장':isCourse?'커리큘럼 만들기':isFixed?'고정 일정 추가':'학습 추가하고 배치'}</button>
        </form>;
      });

      const SlotDetail=useStable(function SlotDetail({slot}){
        const [difficulty,setDifficulty]=useState('보통');
        const [rate,setRate]=useState(1);
        const [move,setMove]=useState(false);
        const task=taskOf(slot),course=courseOf(slot),session=data.session?.slotId===slot.id;
        if(!task)return <p>학습을 찾을 수 없어요.</p>;
        return <div className="space-y-5">
          <div className="flex flex-wrap gap-2 items-center text-xs"><span className="rounded-md px-2 py-1" style={{background:course.bg,color:course.text}}>{course.name}</span><span className="text-muted">{shortDate(slot.day)} · {hm(slot.start)}–{hm(slot.start+slot.dur)}</span><span className="text-muted">· {STATUS[slot.status]}</span></div>
          {slot.status==='PLANNED'?<>
            <div className="rounded-xl bg-paper p-4">
              <div className="flex justify-between items-center"><h3 className="text-xs font-medium">집중 학습 세션</h3><span className="text-xs text-muted">예정 {slot.dur}분</span></div>
              {session?<><Elapsed session={data.session}>{ms=><><div className="my-5 text-center text-4xl font-semibold tabular-nums">{clockText(ms)}</div>{ms>slot.dur*3*60000&&<p className="text-xs text-amber-800 mb-3">예정 시간의 3배가 지났어요. 계속 학습 중인지 확인해 주세요.</p>}</>}</Elapsed><div className="flex gap-2"><Button className="flex-1" icon={data.session.running?Pause:Play} onClick={toggleTimer}>{data.session.running?'일시정지':'재개'}</Button><Button className="flex-1" onClick={()=>stopTimer('타이머를 종료했어요. 아래에서 결과를 직접 기록해 주세요.')}>타이머 종료</Button></div></>:<Button primary className="mt-4 w-full" icon={Play} onClick={()=>startSession(slot)}>{task.url?'자료 열고 학습 시작':'타이머로 학습 시작'}</Button>}
              <p className="mt-3 text-[10px] leading-5 text-muted">경과 시간은 참고용이에요. 완료 여부는 직접 기록해 주세요.</p>
            </div>
            <div><h3 className="text-xs font-semibold mb-3">얼마나 진행하셨나요?</h3><div className="grid grid-cols-5 gap-1.5">{[[1,'완료'],[.75,'75%'],[.5,'50%'],[.25,'25%'],[0,'못 했어요']].map(([value,label])=><button key={value} type="button" onClick={()=>setRate(value)} aria-pressed={rate===value} className={`rounded-lg border py-2.5 text-[11px] ${rate===value?'bg-[#eef2ff] border-brand text-brand':'border-line text-muted hover:bg-paper'}`}>{label}</button>)}</div></div>
            {rate>0&&<div><h3 className="text-xs font-semibold mb-3">체감 난이도</h3><div className="grid grid-cols-3 gap-2">{['쉬움','보통','어려움'].map(label=><button type="button" key={label} onClick={()=>setDifficulty(label)} aria-pressed={difficulty===label} className={`rounded-lg border py-2 text-xs ${difficulty===label?'border-brand bg-[#eef2ff] text-brand':'border-line text-muted hover:bg-paper'}`}>{label}</button>)}</div><p className="text-[10px] text-muted mt-2">난이도에 맞춰 필요한 복습을 배치해 드려요.</p></div>}
            <Button primary className="w-full" icon={Check} onClick={()=>record(slot.id,rate,difficulty)}>결과 기록하기</Button>
            <div className="border-t border-line pt-4 flex gap-2 flex-wrap">
              <Button icon={slot.pinned?Unlock:Lock} onClick={()=>mutate(d=>{d.slots.find(s=>s.id===slot.id).pinned=!slot.pinned;},slot.pinned?'시간 고정을 해제했어요.':'자동 배치에서 보호하는 일정이에요.',true)}>{slot.pinned?'고정 해제':'시간 고정'}</Button>
              <Button icon={Calendar} onClick={()=>setMove(!move)}>일정 이동</Button>
              <Button onClick={()=>postpone(slot.id)}>내일로 옮기기</Button>
              <Button onClick={()=>mutate(d=>{
                if(d.session?.slotId===slot.id)throw new Error('진행 중인 타이머를 먼저 종료해 주세요.');
                const s=d.slots.find(z=>z.id===slot.id);s.status='CANCELLED';s.cancelReason='USER_PASS';
              },'오늘 일정만 취소했어요. ‘자동 배치’를 누르면 남은 분량을 내일부터 다시 넣어 드려요.')}>오늘은 패스</Button>
              <Button className="!text-red-700" onClick={()=>mutate(d=>{if(d.session?.slotId===slot.id)throw new Error('진행 중인 타이머를 먼저 종료해 주세요.');d.slots=d.slots.filter(z=>z.id!==slot.id);},'일정을 삭제했어요. 학습 분량은 미배치로 돌아갔어요.')}>일정 삭제</Button>
            </div>
            {move&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);moveSlot(slot.id,f.get('day'),minutes(f.get('time')));}} className="p-3 bg-paper rounded-lg space-y-3"><div className="grid grid-cols-2 gap-2"><Field label="이동 날짜" id="move-day"><input id="move-day" name="day" type="date" min={today} defaultValue={slot.day<today?today:slot.day} required className={inputClass}/></Field><Field label="시작 시간" id="move-time"><input id="move-time" name="time" type="time" defaultValue={hm(slot.start)} required className={inputClass}/></Field></div><button type="submit" className="bg-brand text-white rounded-lg text-xs py-2 w-full">옮기고 시간 고정</button></form>}
          </>:<>
            <div className="rounded-xl bg-paper p-5 text-center"><CheckCircle className="mx-auto w-8 h-8 text-brand mb-3" aria-hidden="true"/><p className="font-semibold">{slot.actual||0}분 학습 기록</p><p className="mt-2 text-xs text-muted">{slot.difficulty?`난이도 ${slot.difficulty} · `:''}{slot.saveEarned?`휴식 ${slot.saveEarned}분 모음`:STATUS[slot.status]}{slot.mastered?' · 복습 숙련':''}{slot.defended?' · 휴식으로 메움':''}</p></div>
            <Button className="w-full" icon={RefreshCw} onClick={()=>revertRecord(slot.id)}>기록 되돌리기</Button>
            {['PARTIAL','MISSED'].includes(slot.status)&&!slot.defended&&<Button className="w-full" onClick={()=>mutate(d=>{
              if(slot.day<addDays(today,-6)||slot.day>today)throw new Error('서비스 날짜 기준 최근 7일 이내에만 방어할 수 있어요.');
              ledger(d,'학습 세이브 방어',-30);d.slots.find(z=>z.id===slot.id).defended=true;
            },'모은 휴식 30분으로 메웠어요. 실제 학습 기록은 그대로 보존돼요.')}>모은 휴식 30분으로 메우기</Button>}
          </>}
        </div>;
      });

      const Preview=useStable(function Preview(){
        const [selected,setSelected]=useState(data.tasks.filter(t=>!t.archived).map(t=>t.id));
        const next=modal.next;
        const signature=slots=>slots.map(s=>`${s.day}/${s.start}/${s.dur}`).sort().join('|');
        const rows=data.tasks.filter(t=>!t.archived).map(t=>{
          const old=data.slots.filter(s=>s.task===t.id&&s.status==='PLANNED'&&s.kind==='study');
          const after=next.slots.filter(s=>s.task===t.id&&s.status==='PLANNED'&&s.kind==='study');
          return {task:t,old,after,changed:signature(old)!==signature(after)};
        }).filter(r=>r.changed);
        return <div className="space-y-4">
          <div className="rounded-lg bg-[#eef2ff] p-3 flex items-start gap-2 text-xs leading-6 text-[#4338ca]"><Lock className="w-4 h-4 shrink-0 mt-1" aria-hidden="true"/>완료 기록, 복습, 진행 중 세션과 고정 일정은 보호해요. 마감일과 선행 학습 순서를 지켜 계산했어요.</div>
          <div className="divide-y divide-line">{rows.map(r=><label key={r.task.id} className="flex items-start gap-3 py-4"><input type="checkbox" className="mt-1" checked={selected.includes(r.task.id)} onChange={e=>setSelected(e.target.checked?[...selected,r.task.id]:selected.filter(id=>id!==r.task.id))}/><span className="flex-1"><span className="block text-sm font-medium">{r.task.title}</span><span className="mt-1 block text-xs text-muted">{r.old.length}번 → {r.after.length}번{remaining(next,r.task.id)>0?` · 못 넣은 분량 ${remaining(next,r.task.id)}분`:''}</span><span className="mt-1 block text-xs leading-5">{[...r.after].sort((a,b)=>a.day===b.day?a.start-b.start:a.day<b.day?-1:1).slice(0,4).map(s=>`${slotWhen(s)} ${s.dur}분`).join(', ')}{r.after.length>4?` 외 ${r.after.length-4}번`:''}</span>{r.after.some(s=>s.day>data.curricula.find(c=>c.id===r.task.cur).end)&&<span className="block mt-1 text-xs text-[#7a4c12]">목표일 뒤로 {r.after.filter(s=>s.day>data.curricula.find(c=>c.id===r.task.cur).end).length}번 넘어가요</span>}</span></label>)}</div>
          {!rows.length&&<div className="text-center py-6 text-muted text-sm">다시 배치할 일정이 없어요.</div>}
          <Button primary className="w-full" disabled={!rows.some(r=>selected.includes(r.task.id))} onClick={()=>{
            if(data.revision!==modal.revision||Date.now()-modal.created>86400000){notify('변경안이 만료됐어요. 다시 계산해 주세요.',true);close();return;}
            const chosen=new Set(rows.filter(r=>selected.includes(r.task.id)).map(r=>r.task.id));
            const candidate=clone(data);
            const newIds=new Set(next.slots.map(s=>s.id));
            candidate.slots=candidate.slots.filter(s=>!chosen.has(s.task)||newIds.has(s.id));
            const ids=new Set(candidate.slots.map(s=>s.id));
            next.slots.forEach(s=>{if(chosen.has(s.task)&&!ids.has(s.id))candidate.slots.push(s);});
            const active=candidate.slots.filter(s=>!['CANCELLED','MISSED'].includes(s.status));
            const collision=active.some((s,i)=>active.slice(i+1).some(z=>z.day===s.day&&s.start<z.start+z.dur+data.settings.break&&s.start+s.dur+data.settings.break>z.start));
            if(collision){notify('부분 적용 시 기존 일정과 충돌해요. 변경 항목을 모두 선택해 주세요.',true);return;}
            mutate(d=>{d.slots=candidate.slots;},'선택한 학습의 새 일정을 적용했어요.');
          }}>선택한 변경안 적용</Button>
        </div>;
      });

      const RestForm=useStable(function RestForm(){
        const [day,setDay]=useState(addDays(today,1));
        const cap=capacity(data,day),cost=cap<=60?60:cap<=90?90:120;
        return <form onSubmit={e=>{
          e.preventDefault();
          mutate(d=>{
            if(d.rest[day])throw new Error('이미 공식 휴식일이에요.');
            if(d.slots.some(s=>s.day===day&&['DONE','PARTIAL'].includes(s.status)))throw new Error('이미 학습 기록이 있는 날은 휴식일로 지정할 수 없어요.');
            if(d.session&&d.slots.find(s=>s.id===d.session.slotId)?.day===day)throw new Error('진행 중인 세션을 먼저 종료해 주세요.');
            ledger(d,'공식 휴식일 지정',-cost);
            d.rest[day]=cost;
            const moving=d.slots.filter(s=>s.day===day&&s.status==='PLANNED');
            moving.forEach(s=>{s.status='CANCELLED';s.cancelReason='REST_DAY';});
            moving.forEach(s=>place(d,s.task,s.dur,addDays(day,1),{kind:s.kind,parent:s.parent,source:s.source}));
          },'공식 휴식일을 지정했어요. 남은 일정은 이후로 배치했어요.');
        }} className="space-y-5">
          <Field label="쉬어 갈 날짜" id="rest-date"><input id="rest-date" name="day" type="date" max={LAST_DAY} min={today} value={day} onChange={e=>setDay(e.target.value)} required className={inputClass}/></Field>
          <div className="rounded-xl bg-paper p-4 text-xs leading-7"><div className="flex justify-between"><span className="text-muted">해당 날짜 학습 상한</span><span>{cap}분</span></div><div className="flex justify-between"><span className="text-muted">필요한 휴식</span><span className="text-brand font-semibold">{cost}분 · {cost/30}장</span></div><div className="flex justify-between"><span className="text-muted">모은 휴식</span><span>{data.save}분</span></div></div>
          <p className="text-xs text-muted leading-6">완료 기록은 변경하지 않아요. 예정 학습을 이후 일정으로 옮기며, 배치할 수 없는 분량은 미배치 학습량으로 보관해요.</p>
          <button type="submit" disabled={data.save<cost} className="w-full py-3 rounded-lg bg-brand hover:bg-[#4338ca] text-white text-sm disabled:opacity-40">{data.save<cost?'모은 휴식이 부족해요':'휴식일로 지정하기'}</button>
        </form>;
      });

      const ModalContent=useStable(function ModalContent(){
        if(!modal)return null;
        const shared={onClose:close};
        if(['task','curriculum','fixed'].includes(modal.type)){
          const labels={task:'학습',curriculum:'커리큘럼',fixed:'고정 일정'};
          return <Modal {...shared} title={`${labels[modal.type]} ${modal.edit?'수정':'추가'}`} description={modal.type==='task'?'학습 분량을 나누어 무리 없는 시간표를 만들어요.':undefined}><EntityForm {...modal}/></Modal>;
        }
        if(modal.type==='slot'){
          const s=data.slots.find(s=>s.id===modal.id);if(!s)return null;
          return <Modal {...shared} title={`${s.kind==='review'?'복습 · ':''}${taskOf(s)?.title}${partOf(data,s)?` (${partOf(data,s)})`:''}`}><SlotDetail slot={s}/></Modal>;
        }
        if(modal.type==='preview')return <Modal {...shared} wide title="자동 배치 미리보기" description="아직 적용되지 않았어요. 변경 내용을 확인한 후 선택해 주세요."><Preview/></Modal>;
        if(modal.type==='rest')return <Modal {...shared} title="쉬어 가는 날을 계획하세요" description="휴식도 오래 이어 가기 위한 좋은 루틴이에요."><RestForm/></Modal>;
        if(modal.type==='ledger')return <Modal {...shared} title="모은 휴식 내역" description={`현재 잔액 ${data.save}분 · 최대 240분`}>
          <div className="divide-y divide-line">{data.ledger.map(l=><div key={l.id} className="py-3 flex justify-between items-center"><div><p className="text-xs">{l.label}</p><p className="text-[10px] text-muted mt-1">{shortDate(l.day)}</p></div><span className={`text-sm tabular-nums font-medium ${l.amount>0?'text-brand':'text-muted'}`}>{l.amount>0?'+':''}{l.amount}분</span></div>)}</div>
        </Modal>;
        if(modal.type==='mode')return <Modal {...shared} title="오늘의 에너지에 맞춰" description="모드를 바꾸어도 기존 기록이나 일정은 자동으로 변경하지 않아요.">
          <div className="space-y-3">{[['normal','일반 모드','설정한 일일 상한으로 꾸준히 진행해요.',Sun],['low','저에너지 모드','오늘만 30분. 작게 시작해도 충분해요.',Zap],['recovery','회복 모드','하루 30분, 학습 3회 완료 후 일반 모드로 돌아가요.',Heart]].map(([id,label,text,Icon])=><button type="button" key={id} onClick={()=>mutate(d=>{d.mode=id;d.recovery=0;},`${label}로 전환했어요. 자동 배치에서 새 일정을 확인해 주세요.`)} className={`text-left border rounded-xl p-4 w-full flex gap-3 ${data.mode===id?'bg-[#eef2ff] border-brand':'border-line hover:bg-paper'}`}><Icon className="w-5 h-5 text-brand shrink-0" aria-hidden="true"/><span><span className="font-medium text-sm">{label}</span><span className="block mt-1 text-xs leading-6 text-muted">{text}</span></span>{data.mode===id&&<Check className="w-4 h-4 ml-auto shrink-0 text-brand" aria-hidden="true"/>}</button>)}</div>
        </Modal>;
        if(modal.type==='shutdown')return <Modal {...shared} title="오늘 하루도 수고했어요" description="아직 기록하지 않은 학습을 확인하고 하루를 마무리하세요.">
          <div className="rounded-lg bg-paper p-4 mb-4 text-xs text-muted">오늘 실제 학습 <strong className="text-ink">{todaySlots.reduce((a,s)=>a+(s.actual||0),0)}분</strong> · 정리할 일정 <strong className="text-ink">{pending.length}개</strong>{(()=>{const ahead=todaySlots.filter(s=>s.status==='PLANNED'&&!pending.includes(s)).length;return ahead?<> · 아직 시간이 안 된 일정 <strong className="text-ink">{ahead}개</strong></>:null;})()}</div>
          <div className="divide-y divide-line">{pending.map(s=><button type="button" key={s.id} onClick={()=>setModal({type:'slot',id:s.id})} className="w-full py-3 flex items-center justify-between gap-3 text-left hover:text-brand"><span className="text-xs">{taskOf(s)?.title}<span className="block text-[10px] text-muted mt-1">{shortDate(s.day)} {hm(s.start)} · {s.dur}분</span></span><ChevronRight className="w-4 h-4 text-muted" aria-hidden="true"/></button>)}</div>
          {pending.length>1&&<Button className="w-full mt-3" icon={RefreshCw} onClick={clearOverdue}>모두 못 했어요 · 앞으로 다시 배치</Button>}
          {!pending.length&&<p className="text-sm text-muted text-center py-5">{todaySlots.some(s=>s.status==='PLANNED')?'지나간 일정은 모두 정리했어요.':'정리할 일정이 없어요. 편안한 저녁 보내세요.'}</p>}
          <Button primary className="w-full mt-4" onClick={()=>mutate(d=>{if(!d.closed.includes(today))d.closed.push(today);},'오늘의 마감을 기록했어요. 미기록 학습은 그대로 보존했어요.')}>하루 마감 기록</Button>
        </Modal>;
        if(modal.type==='policies')return <Modal {...shared} wide title="계획이 움직이는 규칙" description="학습을 나누고, 미루고, 저장하는 방식이에요.">
          <div className="rounded-lg bg-[#eef2ff] text-[#4338ca] text-xs leading-6 p-4 mb-5">학습 데이터는 계정별로 저장되고 여러 기기에서 함께 봅니다. 다른 기기에서 먼저 바뀌면 충돌을 알려 드립니다. 일정 시작 전 푸시 알림은 알림 메뉴에서 기기별로 켤 수 있습니다.</div>
          <ol className="divide-y divide-line">{POLICIES.map(([title,text],i)=><li key={title} className="py-3"><h3 className="text-xs font-semibold">{i+1}. {title}</h3><p className="text-xs text-muted leading-6 mt-1">{text}</p></li>)}</ol>
        </Modal>;
        if(modal.type==='backup')return <Modal {...shared} title="내 학습 데이터 관리" description="학습 데이터는 계정별로 서버에 저장되고, 이 브라우저에는 사본이 남아요. 중요한 기록은 정기적으로 백업하세요.">
          <div className="space-y-3"><Button className="w-full" icon={Download} onClick={()=>download()}>백업 파일 내보내기</Button><Button className="w-full" icon={Upload} onClick={()=>fileRef.current?.click()}>백업 파일 가져오기</Button><Button className="w-full !text-red-700" icon={Trash2} onClick={()=>setModal({type:'reset'})}>모든 데이터 초기화</Button><p className="text-[11px] text-muted leading-6">이 앱에서 내보낸 백업 파일만 가져올 수 있어요.</p></div>
        </Modal>;
        if(modal.type==='import')return <Modal {...shared} title="백업 파일을 가져올까요?" description="현재 데이터가 파일 내용으로 교체됩니다. 직전 작업 되돌리기로 복원할 수 있어요."><div className="text-xs text-muted mb-5">커리큘럼 {modal.parsed.curricula.length}개 · 학습 {modal.parsed.tasks.length}개 · 일정 {modal.parsed.slots.length}개</div><Button primary className="w-full" onClick={()=>{setUndo(clone(data));setData({...modal.parsed,session:null,revision:data.revision+1});close();notify('백업을 가져왔어요. 진행 중이던 타이머는 재개하지 않았어요.');}}>현재 데이터를 백업으로 교체</Button></Modal>;
        if(modal.type==='deleteTask')return <Modal {...shared} title="이 학습을 삭제할까요?" description="예정된 일정은 취소되고, 완료 기록은 보관됩니다.">
          <div className="flex gap-3"><Button className="flex-1" onClick={close}>취소</Button><Button className="flex-1 !text-red-700" onClick={()=>mutate(d=>{
            if(d.session&&d.slots.some(s=>s.id===d.session.slotId&&s.task===modal.id))throw new Error('진행 중인 타이머를 먼저 종료해 주세요.');
            d.tasks=d.tasks.map(t=>t.id===modal.id?{...t,archived:true}:t);d.slots=d.slots.map(s=>s.task===modal.id&&s.status==='PLANNED'?{...s,status:'CANCELLED',cancelReason:'TASK_ARCHIVED'}:s);d.tasks.forEach(t=>{if(t.pre===modal.id)t.pre='';});
          },'학습을 삭제했어요. 완료 기록은 보관되고, 예정된 일정은 취소됐어요.')}>삭제</Button></div>
        </Modal>;
        if(modal.type==='logout')return <Modal {...shared} title="저장되지 않은 변경이 있어요" description="지금 로그아웃하면 서버에 저장되지 않은 변경이 이 기기에서 지워지고 되돌릴 수 없어요.">
          <div className="space-y-3"><Button className="w-full" icon={Download} onClick={exportUnsynced}>먼저 백업 파일로 내보내기</Button><div className="flex gap-3"><Button className="flex-1" onClick={close}>취소</Button><Button className="flex-1 !text-red-700" onClick={()=>logout(modal.everywhere)}>그래도 로그아웃</Button></div></div>
        </Modal>;
        if(demo&&['notifications','security','reset'].includes(modal.type))return <Modal {...shared} title="가입하면 쓸 수 있어요" description="지금은 보기 계획을 둘러보는 중이에요."><Button primary className="w-full" onClick={()=>endDemo('register')}>가입하고 내 계획 만들기</Button></Modal>;
        if(modal.type==='notifications')return <Modal {...shared} title="알림" description="일정이 시작되기 전에 이 기기로 알려 드려요.">{native()?<NativeReminder/>:<PushSettings/>}</Modal>;
        if(modal.type==='security')return <Modal {...shared} title="보안 · 로그인 기기" description="로그인된 기기를 확인하고, 필요하면 로그아웃하거나 비밀번호를 바꿀 수 있어요."><SecurityPanel onLogoutAll={()=>requestLogout(true)}/></Modal>;
        if(modal.type==='deleteAccount')return <Modal {...shared} title="계정을 삭제할까요?" description="계정과 모든 학습 데이터가 영구 삭제되며 되돌릴 수 없어요."><DeleteAccountForm/></Modal>;
        if(modal.type==='reset')return <Modal {...shared} title="모든 학습 데이터를 지울까요?" description="커리큘럼, 학습, 일정, 기록, 모은 휴식이 모두 삭제됩니다. 직전 상태는 되돌리기로 복구할 수 있어요.">
          <div className="flex gap-3"><Button className="flex-1" onClick={close}>취소</Button><Button className="flex-1 !text-red-700" onClick={()=>{const fresh=createInitial();setUndo(clone(data));setData({...fresh,revision:data.revision+1});close();notify('데이터를 초기화했어요. 되돌리기로 복구할 수 있어요.');}}>초기화</Button></div>
        </Modal>;
        if(modal.type==='deleteCourse'||modal.type==='deleteFixed')return <Modal {...shared} title="정말 삭제할까요?" description={modal.type==='deleteCourse'?'이 커리큘럼의 학습은 보관되고, 예정된 일정은 취소됩니다. 완료 기록은 그대로 남아요.':'고정 일정이 학습 가능 시간에서 더 이상 제외되지 않습니다.'}>
          <div className="flex gap-3"><Button className="flex-1" onClick={close}>취소</Button><Button className="flex-1 !text-red-700" onClick={()=>mutate(d=>{
            if(modal.type==='deleteFixed')d.fixed=d.fixed.filter(f=>f.id!==modal.id);
            else{
              const ids=d.tasks.filter(t=>t.cur===modal.id).map(t=>t.id);
              if(d.session&&d.slots.some(s=>s.id===d.session.slotId&&ids.includes(s.task)))throw new Error('진행 중인 세션을 먼저 종료해 주세요.');
              d.curricula=d.curricula.map(c=>c.id===modal.id?{...c,archived:true}:c);d.tasks=d.tasks.map(t=>ids.includes(t.id)?{...t,archived:true}:t);d.slots=d.slots.map(s=>ids.includes(s.task)&&s.status==='PLANNED'?{...s,status:'CANCELLED',cancelReason:'TASK_ARCHIVED'}:s);d.tasks.forEach(t=>{if(ids.includes(t.pre))t.pre='';});setCourseFilter('all');
            }
          },'삭제했어요. 직전 작업 되돌리기로 복구할 수 있어요.')}>삭제</Button></div>
        </Modal>;
        return null;
      });

      if(!token&&!demo)return <main id="main-content"><AuthScreen note={authNote} onAuthed={signedIn} start={authStart} onTry={startDemo}/></main>;
      const syncLabel={idle:'',loading:'',pending:'저장 중',saved:'서버에 저장됨',offline:'오프라인 · 연결되면 자동 저장',conflict:'다른 기기와 충돌했어요',retry:'저장하지 못했어요. 다시 시도합니다',error:'이 변경은 저장하지 못했어요'}[sync];
      return <div className="studio-shell min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
        <div className="hidden lg:block sticky top-0 h-dvh"><Sidebar/></div>
        {mobile&&<div className="fixed inset-0 z-40 lg:hidden bg-ink/30" onClick={()=>setMobile(false)}><div className="w-[270px] max-w-[85vw] h-dvh overflow-y-auto" onClick={e=>e.stopPropagation()}><Sidebar/></div><button type="button" aria-label="메뉴 닫기" onClick={()=>setMobile(false)} className="absolute top-4 right-4 p-2 bg-white rounded-lg"><X className="w-5 h-5" aria-hidden="true"/></button></div>}
        <main id="main-content" className="min-w-0">
          {demo&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-ink px-4 py-2.5 text-sm text-white sm:px-7"><span>보기 계획이에요. 마음껏 눌러 봐도 저장되지 않아요.</span><button type="button" className="min-h-9 rounded-lg bg-white px-3 text-sm font-semibold text-ink" onClick={()=>endDemo('register')}>가입하고 내 계획 만들기</button></div>}
          <header className="studio-topbar h-[72px] px-4 sm:px-7 border-b border-line bg-white flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0"><IconButton icon={Menu} label="메뉴 열기" className="lg:hidden" onClick={()=>setMobile(true)}/><span className="text-xs text-muted hidden sm:inline">나의 학습 공간</span><ChevronRight className="w-3 h-3 text-muted hidden sm:block" aria-hidden="true"/><span className="text-xs font-medium truncate">{NAV.find(n=>n.id===view)?.label}</span></div>
            <div className="flex items-center gap-2 sm:gap-4">
              <div className="relative hidden md:block"><Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-muted" aria-hidden="true"/><label htmlFor="global-search" className="sr-only">학습 검색</label><input id="global-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="학습을 검색해 보세요" className="w-44 xl:w-52 rounded-lg bg-paper py-2 pl-9 pr-3 text-[11px] border border-transparent focus:bg-white"/></div>
              {syncLabel&&<span role="status" className="hidden md:inline text-[11px] text-muted">{syncLabel}</span>}
              <IconButton icon={studyTheme==='dark'?Sun:Moon} label="다크 학습 모드" aria-pressed={studyTheme==='dark'} onClick={()=>setStudyTheme(studyTheme==='dark'?'light':'dark')}/>
              <IconButton icon={Download} label="데이터 백업 관리" onClick={()=>setModal({type:'backup'})}/>
              <span className="relative"><IconButton icon={Bell} label={`정리할 학습 ${pending.length}개`} onClick={()=>setModal({type:'shutdown'})}/>{pending.length>0&&<span className="absolute right-2 top-1.5 w-1.5 h-1.5 rounded-full bg-brand border border-white"/>}</span>
              <span className="hidden sm:block h-6 w-px bg-line"/>
              <button type="button" onClick={()=>setModal({type:'backup'})} aria-label="나의 저장 공간" className="w-8 h-8 rounded-full bg-[#eef2ff] text-brand text-xs font-semibold">나</button>
            </div>
          </header>

          <div className="studio-workspace p-4 pb-28 sm:p-7 sm:pb-28 lg:pb-7 xl:px-8 max-w-[1500px] mx-auto">
            {sync==='retry'&&<div role="alert" className="mb-4 p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-800">아직 서버에 저장하지 못했어요. 이 기기에는 남아 있고, 15초마다 다시 저장해 볼게요.</div>}
            {storageError&&<div role="alert" className="mb-4 p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-800">브라우저에 저장하지 못했어요. 데이터 백업에서 백업 파일을 내보내 주세요.</div>}
            {sync==='conflict'&&<div role="alert" className="mb-4 p-3 border border-amber-200 bg-amber-50 rounded-lg text-xs text-amber-900 flex flex-wrap items-center gap-3">다른 기기에서 먼저 바뀌어서 이 기기의 변경이 아직 저장되지 않았어요. 변경 내용은 이 기기에 백업되어 있어요. <button type="button" className="rounded-md bg-white border border-amber-300 px-2 py-1 font-semibold" onClick={()=>restoreLocal()}>내 변경 복원</button><button type="button" className="rounded-md bg-white border border-amber-300 px-2 py-1 font-semibold" onClick={()=>keepServer()}>서버 버전 사용 (내 변경 버림)</button></div>}
            <div className="studio-page-heading flex flex-wrap justify-between items-start gap-4">
              <div><p className="studio-eyebrow mb-2">{view==='today'?'DAILY PLANNER / 01':'MY STUDY WORKSPACE / 02'}</p><div className="flex items-center gap-2"><h1 className="text-[24px] sm:text-[26px] font-semibold tracking-tight leading-snug">{view==='today'?'오늘도, 나의 속도로':NAV.find(n=>n.id===view)?.label}</h1><span className="hidden sm:inline text-[10px] px-2 py-1 border border-[#c7d2fe] text-brand rounded-full bg-[#eef2ff]">나의 루틴</span></div><p className="text-xs text-muted mt-1">{view==='today'?`${shortDate(today)} ${DAY_NAMES[dayIndex(today)]}요일`:ABOUT_VIEW[view]}</p></div>
              <div className="flex gap-2"><Button icon={RefreshCw} onClick={openPreview}>자동 배치</Button><Button primary icon={Plus} onClick={()=>setModal({type:'task'})}>학습 추가</Button></div>
            </div>

            {view!=='today'&&<><section className={`${view==='stats'?'grid':'hidden md:grid'} grid-cols-2 md:grid-cols-4 mt-6 rounded-xl border border-line bg-white shadow-panel overflow-hidden`} aria-label={`${weekName} 핵심 지표`}>
              {[
                {label:`${weekName} 학습`,value:nf(planned),unit:'분',sub:`${weekly.length}개의 학습 일정`,icon:Calendar},
                {label:'완료한 학습',value:nf(actual),unit:'분',sub:`${weekly.filter(s=>s.status==='DONE').length}개 일정 완료`,icon:CheckCircle},
                {label:'주간 달성률',value:percent,unit:'%',sub:'예정된 학습 시간 기준',icon:Target},
                {label:'미배치 학습량',value:nf(totalRemaining),unit:'분',sub:'자동 배치로 일정 만들기',icon:Clock}
              ].map((m,i)=><div key={m.label} className={`px-4 sm:px-5 py-4 ${i%2?'border-l border-line':''} ${i>1?'border-t md:border-t-0 md:border-l border-line':''}`}>
                <div className="flex items-center justify-between text-xs text-muted"><span>{m.label}</span><m.icon className="w-3.5 h-3.5 text-[#9991ad]" aria-hidden="true"/></div><div className="mt-2.5 flex items-baseline gap-1"><span className="text-[25px] font-semibold tabular-nums tracking-tight">{m.value}</span><span className="text-xs text-muted">{m.unit}</span></div><p className="mt-1 text-[10px] text-muted">{m.sub}</p>
              </div>)}
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 my-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center border border-line rounded-lg bg-white"><IconButton icon={ChevronRight} label="이전 주" className="rotate-180 !rounded-none" onClick={()=>shiftWeek(-1)}/><span className="text-xs px-1 font-medium tabular-nums">{new Date(week+'T12:00:00').getFullYear()}년 {+week.slice(5,7)}월 {+week.slice(8)}일 – {+days[6].slice(5,7)!==+week.slice(5,7)?`${+days[6].slice(5,7)}월 `:''}{+days[6].slice(8)}일</span><IconButton icon={ChevronRight} label="다음 주" className="!rounded-none" onClick={()=>shiftWeek(1)}/></div>
                <Button className="!text-xs !py-2" onClick={()=>{setWeek(weekStart(today));setSelectedDay(today);}}>오늘</Button>
                {undo&&<button type="button" className="text-[11px] text-brand hover:underline px-2" onClick={()=>{setData({...undo,revision:data.revision+1});setUndo(null);notify('직전 작업을 되돌렸어요.');}}>되돌리기</button>}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={()=>setModal({type:'mode'})} className="flex items-center gap-1.5 text-[11px] text-muted hover:text-brand px-2 py-2"><span className="w-1.5 h-1.5 bg-[#10b981] rounded-full"/>{data.mode==='normal'?'일반 모드':data.mode==='low'?'저에너지 모드':`회복 모드 ${data.recovery}/3`}<ChevronDown className="w-3 h-3" aria-hidden="true"/></button>
                <Button className="!text-[11px]" icon={CheckCircle} onClick={()=>setModal({type:'shutdown'})}>하루 마감</Button>
              </div>
            </div>

            </>}
            {activeSlot&&view!=='today'&&<div className="mb-4 rounded-xl border border-[#c7d2fe] bg-[#eef2ff] px-4 py-3 flex flex-wrap items-center gap-3"><span className="w-2 h-2 rounded-full bg-brand"/><button type="button" onClick={()=>setFocus(true)} className="min-h-11 text-xs font-medium text-brand hover:underline">{taskOf(activeSlot)?.title}</button><span className="text-sm font-semibold tabular-nums text-brand ml-auto"><Elapsed session={data.session}>{clockText}</Elapsed></span><IconButton icon={data.session.running?Pause:Play} label={data.session.running?'타이머 일시정지':'타이머 재개'} onClick={toggleTimer}/></div>}

            {(view==='cal'||view==='today')&&!data.curricula.some(c=>!c.archived)&&<div className={view==='today'?'mt-6':'mb-5'}><EmptyState title="배울 것부터 적어 보세요" text="과목 이름과 단원 목록만 적으면 매일 할 만큼 나누어 시간표에 넣어 드려요." action="첫 커리큘럼 만들기" onClick={()=>setModal({type:'curriculum'})}/></div>}
            {view==='today'?data.curricula.some(c=>!c.archived)&&<div className="mt-6"><TodayView fresh={!data.slots.some(s=>s.status==='DONE'||s.status==='PARTIAL')&&!focusOn(data,today)} partOf={s=>partOf(data,s)} slots={todaySlots} now={currentMinute(today)} taskOf={taskOf} courseOf={courseOf} statusText={STATUS} streak={streak(data,today)} focus={focusOn(data,today)} percent={thisWeek} overdue={pending.some(s=>s.day<today)?pending.length:0} activeId={activeSlot?.id} next={nextDay&&shortDate(nextDay)} onOpen={s=>setModal({type:'slot',id:s.id})} onStart={startSession} onFocus={()=>setFocus(true)} onAdd={()=>setModal({type:'task'})} onTidy={()=>setModal({type:'shutdown'})}/></div>:view==='cal'?<div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_248px] gap-5 items-start"><CalendarView/><RightPanel/></div>:view==='board'?<BoardView/>:view==='plan'?<PlanView/>:<StatsView/>}

            <footer className="studio-footer mt-6 flex flex-wrap gap-2 justify-between text-[10px] text-muted">
              <span>오늘의 작은 실천이 내일의 실력이 됩니다.</span><button type="button" className="hover:text-brand flex items-center gap-1" onClick={()=>setModal({type:'policies'})}><Lock className="w-2.5 h-2.5" aria-hidden="true"/>{demo?'규칙 보기':'저장 안내'}</button>
              {demo?<><button type="button" className="hover:text-brand" onClick={()=>endDemo('login')}>둘러보기 끝내기</button><a href="/terms.html" className="hover:text-brand">이용약관</a><a href="/privacy.html" className="hover:text-brand">개인정보 처리방침</a></>:<><button type="button" className="hover:text-brand" onClick={()=>requestLogout()}>로그아웃</button><button type="button" className="hover:text-brand" onClick={()=>setModal({type:'notifications'})}>알림</button><button type="button" className="hover:text-brand" onClick={()=>setModal({type:'security'})}>보안·기기</button><a href="/terms.html" className="hover:text-brand">이용약관</a><a href="/privacy.html" className="hover:text-brand">개인정보 처리방침</a><button type="button" className="hover:text-red-700" onClick={()=>setModal({type:'deleteAccount'})}>계정 삭제</button></>}
            </footer>
          </div>
        </main>
        <nav aria-label="하단 메뉴" className="studio-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"><ul className="mx-auto grid max-w-lg grid-cols-5">{NAV.map(({id,label,short,icon:Icon})=><li key={id}><button type="button" onClick={()=>goTo(id)} aria-label={label} aria-current={view===id?'page':undefined} className={`flex min-h-15 w-full flex-col items-center justify-center gap-1 text-xs ${view===id?'font-semibold text-brand':'text-muted'}`}><Icon className="h-5 w-5" aria-hidden="true"/>{short||label}</button></li>)}</ul></nav>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="학습 백업 파일 선택" onChange={importFile}/>
        {modal&&<React.Fragment key={`${modal.type}:${modal.id||modal.edit?.id||''}`}><ModalContent/></React.Fragment>}
        {focus&&activeSlot&&<FocusScreen session={data.session} elapsedMs={sessionMs} minutes={activeSlot.dur} title={`${activeSlot.kind==='review'?'복습 · ':''}${taskOf(activeSlot)?.title}`} course={courseOf(activeSlot).name} url={taskOf(activeSlot)?.url} onToggle={toggleTimer} onFinish={()=>{if(data.session.running)toggleTimer();setFocus(false);setModal({type:'slot',id:activeSlot.id});}} onStop={()=>{setFocus(false);stopTimer('타이머를 껐어요. 집중한 시간은 남겨 두었어요.');}} onClose={()=>setFocus(false)}/>}
        {toast&&<div role="status" aria-live="polite" className="fixed z-[70] bottom-24 lg:bottom-5 left-1/2 -translate-x-1/2 max-w-[calc(100%-32px)] w-max rounded-xl bg-[#182235] shadow-lg px-4 py-3 text-xs text-white flex items-start gap-2">{bad?<AlertCircle className="w-4 h-4 shrink-0 text-[#ffc38a]" aria-hidden="true"/>:<CheckCircle className="w-4 h-4 shrink-0 text-[#a5b4fc]" aria-hidden="true"/>}<span className="leading-5">{toast}</span><button type="button" aria-label="알림 닫기" className="ml-2 p-0.5 hover:text-[#a5b4fc]" onClick={()=>setToast('')}><X className="w-3.5 h-3.5" aria-hidden="true"/></button></div>}
      </div>;
    }
    if(import.meta.env.PROD&&!native()&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js');
    if (!import.meta.env.VITEST) createRoot(document.getElementById('root')).render(<App/>);

    export { App, PushSettings };
  
