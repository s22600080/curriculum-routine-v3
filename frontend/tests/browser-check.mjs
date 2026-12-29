// Build first. Uses an installed Chromium; override CHROMIUM_PATH on CI.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const port = 4178;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' });
const base = `http://127.0.0.1:${port}`;
const screenshots = process.env.CRAFT_SCREENSHOTS;
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* preview starting */ }
    if (i === 99) throw new Error('Preview did not start');
    await new Promise(r => setTimeout(r, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/**', route => route.fulfill({ json: route.request().method() === 'PUT' ? { revision: JSON.parse(route.request().postData()).data.revision } : { data: null } }));
  await page.addInitScript(() => {
    const date = new Date(); date.setHours(date.getHours() - 4);
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const end = new Date(date); end.setDate(end.getDate() + 30);
    const endDay = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2,'0')}-${String(end.getDate()).padStart(2,'0')}`;
    window.snapshots = [];
    window.RoutineApp = { sync: json => window.snapshots.push(JSON.parse(json)), canBack: () => {}, dark: () => {}, awake: () => {}, askNotify: () => {} };
    localStorage.setItem('curriculum-routine-token','browser-test');
    localStorage.setItem('curriculum-routine-react-v21',JSON.stringify({
      schema:21,revision:1,curricula:[{id:'c',name:'수학 · 나의 학습 노트',end:endDay,color:'#3b5bdb',bg:'#edf0ff',text:'#2943ac'}],
      tasks:[{id:'t',cur:'c',title:'1장 함수',total:90,chunk:30,position:0,pre:'',url:''}],
      slots:[{id:'s',task:'t',day,start:540,dur:30,kind:'study',status:'PLANNED',actual:0},{id:'s2',task:'t',day,start:650,dur:30,kind:'study',status:'PLANNED',actual:0}],
      settings:{cap:120,weekend:90,start:540,end:1320,break:10,max:50,days:[0,0,0,0,0,0,0]},
      session:{slotId:'s',elapsed:0,started:Date.now()-31*60000,running:true},save:0,mode:'normal',recovery:0,fixed:[],rest:{},closed:[],ledger:[]
    }));
  });
  // Android WebView textZoom scales computed text, not CSS widths. Freeze each
  // computed font first, then scale it, to avoid compounding inherited sizes.
  const scale = async () => page.evaluate(() => {
    const entries = [...document.querySelectorAll('body *')].map(el=>[el,parseFloat(getComputedStyle(el).fontSize)]);
    entries.forEach(([el,size])=>el.style.setProperty('font-size',`${size*1.5}px`,'important'));
  });
  await page.goto(base);
  await page.getByRole('button',{ name:'집중 화면 보기',exact:true }).click();
  await page.getByRole('timer').waitFor();
  await scale();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth) <= 1,'focus dialog/font150 overflow');
  await page.evaluate(()=>document.querySelectorAll('[style*="font-size"]').forEach(el=>el.style.removeProperty('font-size')));
  if (screenshots) { mkdirSync(screenshots,{recursive:true}); await page.screenshot({path:`${screenshots}/focus-console.png`}); }
  await page.getByRole('button',{ name:'마치고 기록',exact:true }).click();
  await page.getByRole('button',{ name:'결과 기록하기',exact:true }).click();
  const summary = await page.locator('section[aria-label="오늘 요약"]').innerText();
  assert.ok(summary.includes('1일'),`Android E2E exact text missing: ${summary}`);
  assert.match(summary,/3[0-9]분/);
  await page.waitForFunction(() => window.snapshots.at(-1)?.session === null && window.snapshots.at(-1)?.slots.some(s => s.id === 's' && s.status === 'DONE'));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('curriculum-routine-react-v21')));
  assert.equal(stored.session,null);
  assert.equal(stored.slots.find(s=>s.id==='s').actual,30);
  assert.equal(Object.values(stored.settings.focus).reduce((a,b)=>a+b,0),31);
  console.log('PASS: finish → contiguous 1일 / 31분 → persisted completion / native widget snapshot');

  const nav = ['오늘','주간 시간표','요일 보드','계획·설정','학습 현황'];
  const overflow = async label => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 1,`${label}: horizontal overflow ${over}px`);
  };
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:1000});
    for (const theme of ['light','dark']) {
      await page.evaluate(t=>document.documentElement.dataset.studyTheme=t,theme);
      for (const name of nav) {
        const menu = width >= 1024 ? '주 메뉴' : '하단 메뉴';
        await page.getByRole('navigation',{name:menu,exact:true}).getByRole('button',{name,exact:true}).click();
        await page.waitForTimeout(60);
        await overflow(`${width}/${theme}/${name}`);
        if (screenshots && ((width===1440 && name==='오늘') || (width===390 && name==='오늘'))) await page.screenshot({path:`${screenshots}/desk-${width}-${theme}.png`,fullPage:true});
        await scale();
        await overflow(`${width}/${theme}/${name}/font150`);
        await page.evaluate(()=>document.querySelectorAll('[style*="font-size"]').forEach(el=>el.style.removeProperty('font-size')));
      }
    }
  }
  await page.setViewportSize({width:320,height:844});
  await page.getByRole('button',{name:'데이터 백업 관리',exact:true}).click();
  await scale(); await overflow('backup dialog/font150');
  await page.getByRole('button',{name:'닫기',exact:true}).click();
  await page.getByRole('navigation',{name:'하단 메뉴',exact:true}).getByRole('button',{name:'오늘',exact:true}).click();
  await page.getByRole('button',{name:'바로 기록',exact:true}).click();
  await scale(); await overflow('record dialog/font150');
  await page.getByRole('button',{name:'닫기',exact:true}).click();
  assert.deepEqual(errors,[]);
  console.log('PASS: 5 screens × 4 widths × 2 themes, normal + 150% text; dialogs; no JS errors');
  // Theme toggle is functional and survives a complete reload.
  await page.getByRole('button',{name:'다크 학습 모드',exact:true}).click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('curriculum-routine-theme')),'dark');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-study-theme'),'dark');
  console.log('PASS: study mode toggles and persists');
  const entry = await browser.newPage({viewport:{width:320,height:844}});
  for (const path of ['/', '/privacy.html', '/terms.html', '/delete-account.html']) {
    await entry.goto(`${base}${path}`);
    if(path==='/') await entry.getByRole('button',{name:'로그인',exact:true}).waitFor();
    await entry.evaluate(() => {
      const entries=[...document.querySelectorAll('body *')].map(el=>[el,parseFloat(getComputedStyle(el).fontSize)]);
      entries.forEach(([el,size])=>el.style.setProperty('font-size',`${size*1.5}px`,'important'));
    });
    assert.ok(await entry.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1,`${path}/font150 overflow`);
  }
  await entry.close();
  // Fifty isolated persona contexts: each profile gets its own storage,
  // viewport, theme and motion preference, then traverses all five main screens.
  for (let i = 1; i <= 50; i++) {
    const width = [320, 390, 768, 1440][(i - 1) % 4];
    const personaContext = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme: i % 2 ? 'dark' : 'light',
      reducedMotion: i % 3 === 0 ? 'reduce' : 'no-preference',
    });
    await personaContext.addInitScript(() => localStorage.setItem('curriculum-routine-token', 'browser-test'));
    await personaContext.route('**/api/**', route => route.fulfill({
      json: route.request().method() === 'PUT'
        ? { revision: JSON.parse(route.request().postData()).data.revision }
        : { data: null },
    }));
    const personaPage = await personaContext.newPage();
    const personaErrors = [];
    personaPage.on('pageerror', e => personaErrors.push(e.message));
    await personaPage.goto(base);
    const personaNav = i % 2 ? nav : [...nav].reverse();
    for (const [step, name] of personaNav.entries()) {
      const menu = width >= 1024 ? '주 메뉴' : '하단 메뉴';
      await personaPage.getByRole('navigation', { name: menu, exact: true })
        .getByRole('button', { name, exact: true }).click();
      await overflow(`P${String(i).padStart(2, '0')}/${width}/${name}`);
      if (i % 4 === 0 && step === 1) {
        // Interruption-prone profile: leave mid-journey and recover after reload.
        await personaPage.reload();
        await personaPage.getByRole('navigation', { name: menu, exact: true }).waitFor();
        await overflow(`P${String(i).padStart(2, '0')}/recovered-after-reload`);
      }
    }
    assert.deepEqual(personaErrors, [], `P${i} JS errors`);
    await personaContext.close();
    if (i % 10 === 0) console.log(`PASS persona sessions ${i}`);
  }
  console.log('PASS: 50 isolated persona contexts × five navigation screens');
  console.log('PASS: login and all public policy screens at 320px / 150% text');
} finally {
  await browser?.close();
  server.kill();
}
