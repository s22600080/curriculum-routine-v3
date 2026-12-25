// 에뮬레이터에서 앱을 실제로 써 본다. 서버는 시험 컴퓨터의 것이다 (adb reverse). CI(.github/workflows/android.yml)가 부른다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const PKG = 'app.curriculum.routine';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const sh = (...a) => execFileSync('adb', ['shell', ...a], { encoding: 'utf8', maxBuffer: 1 << 27 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => writeFileSync(`${out}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 27 }));
const focus = () => sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"');
const mine = () => /mCurrentFocus.*app\.curriculum\.routine/.test(focus());
const until = async (what, fn, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`기다려도 안 됨: ${what}`);
    await wait(300);
  }
};
const tapText = (re) => {
  let m = null; // 가상 기기가 느리면 화면이 늦게 뜬다
  for (let k = 0; k < 6 && !m; k += 1) {
    if (k) sh('sleep 1.5');
    m = sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml 2>/dev/null; true').match(new RegExp(`${re}[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
  }
  if (!m) throw new Error(`화면에 없음: ${re}`);
  sh(`input tap ${(+m[1] + +m[3]) / 2} ${(+m[2] + +m[4]) / 2}`);
};
const report = [];
let bad = 0;
const save = (more = '') => writeFileSync(`${out}/report.txt`, `${report.join('\n')}\n${more}`);
const check = async (name, fn) => {
  if (/Application Not Responding: (?!app\.curriculum\.routine)/.test(focus())) try { tapText('text="Wait"'); await wait(1500); } catch { /* 가상 기기의 다른 앱이 멈춘 창만 치운다 */ }
  try {
    const v = await fn();
    report.push(`통과  ${name}${v ? ` (${v})` : ''}`);
  } catch (e) {
    bad += 1;
    report.push(`실패  ${name}: ${String(e.message).split('\n').slice(0, 4).join(' / ')}`);
    try { shot(`fail-${bad}`); } catch { /* 화면을 못 찍어도 계속 */ }
  }
  console.log(report.at(-1));
  save();
};
process.on('uncaughtException', (e) => { console.log(e); save(`중단: ${e.stack}\n`); process.exit(1); });
process.on('unhandledRejection', (e) => { throw e; });

const [device] = await _android.devices();
sh('settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0');
sh('settings put secure anr_show_background 0; settings put global hide_error_dialogs 1');
// 언제 돌려도 같은 결과가 나오게 아침 10시로 맞춘다
sh('settings put global auto_time 0; settings put global auto_time_zone 0; service call alarm 3 s16 Asia/Seoul >/dev/null; setprop persist.sys.timezone Asia/Seoul');
await wait(1000);
const d = sh('date +%m%d').trim(), y = sh('date +%Y').trim();
sh(`date ${d}1000${y}.00`);
const clock = sh('date').trim();
sh('logcat -c');
const start = () => sh(`am start -W -n ${PKG}/.MainActivity`);
let page;
const attach = async () => {
  page = await (await device.webView({ pkg: PKG }, { timeout: 60000 })).page();
  page.on('pageerror', (e) => errors.push(e.message));
};
const errors = [];
const reopen = async () => {
  sh(`am force-stop ${PKG}`);
  start();
  await wait(1500);
  await attach();
};
await reopen();
const text = () => page.evaluate(() => document.body.innerText).catch(() => '');
const has = (t, ms) => until(t, async () => (await text()).includes(t), ms);
const click = (sel) => page.locator(sel).first().click();
const tab = (n) => click(`nav[aria-label="하단 메뉴"] button[aria-label="${n}"]`);
const user = `e${Date.now() % 1e9}`, pass = 'test-pass-123';

await check('가입하고 들어간다', async () => {
  await has('로그인');
  shot('01-login');
  await click('text=가입하기');
  await page.fill('input[autocomplete=username]', user);
  await page.fill('input[type=password]', pass);
  await page.check('input[type=checkbox]');
  await click('text=가입하고 시작하기');
  await has('이 화면에서만 보여요');
  shot('01b-recovery-code');
  if (!/^([0-9A-Z]{5}-){3}[0-9A-Z]{5}$/.test(await page.locator('[aria-label="복구 코드"]').innerText())) throw new Error('코드 모양이 다르다');
  await click('text=적어 뒀어요');
  await has('배울 것부터 적어 보세요');
  shot('02-empty');
  return `${clock}, WebView ${(await page.evaluate(() => navigator.userAgent)).match(/Chrome\/(\d+)/)[1]}`;
});
await check('커리큘럼을 만들면 오늘 할 일이 생긴다', async () => {
  await click('text=첫 커리큘럼 만들기');
  await page.fill('#entity-title', '미적분');
  await page.fill('#entity-units', '1장 함수 90분\n2장 극한 2시간\n3장 미분');
  shot('03-form');
  await click('form button[type=submit]');
  await has('집중 시작');
  await wait(7000);
  shot('04-today');
  await until('서버 저장', async () => (await page.evaluate(() => localStorage.getItem('curriculum-routine-base'))) > 0);
});
await check('뒤로 가기가 창을 닫고, 오늘 화면으로 오고, 그다음 앱을 나간다', async () => {
  await tab('주간 시간표');
  await wait(500);
  shot('05-calendar');
  await click('button:has-text("학습 추가")');
  await page.locator('[role=dialog]').waitFor();
  sh('input keyevent BACK');
  await until('창 닫힘', async () => !(await page.locator('[role=dialog]').count()));
  sh('input keyevent BACK');
  await until('오늘', () => page.locator('section[aria-label="지금 할 학습"]').count());
  if (!mine()) throw new Error('너무 일찍 나갔다');
  sh('input keyevent BACK');
  await until('나감', () => !mine());
  await reopen();
  await has('집중 시작');
});
await check('시작 전 알림을 켜면 권한을 묻고 예약된다', async () => {
  await click('footer button:has-text("알림")');
  await click('input[role=switch]');
  await until('권한 창', () => focus().includes('permissioncontroller'));
  tapText('permission_allow_button"');
  await until('켜짐', () => page.locator('input[role=switch]').isChecked());
  await until('예약', () => sh('dumpsys alarm').includes(`${PKG}.SOON`));
  await wait(500);
  shot('06-reminder');
});
await check('버튼으로 홈 화면에 위젯을 놓는다', async () => {
  await click('text=홈 화면에 오늘 할 일 놓기');
  await wait(3000);
  shot('07-widget-ask');
  tapText('text="Add(?: automatically| to home screen)?"');
  await wait(2500);
  sh('input keyevent HOME');
  await wait(2500);
  // 첫 화면에 자리가 없으면 홈 앱이 다음 화면에 놓는다. 느리면 늦게 나타난다.
  const seen = () => sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml 2>/dev/null; true').includes('1장 함수');
  let ok = seen();
  for (let k = 0; k < 6 && !ok; k += 1) { sh(k % 2 ? 'input keyevent HOME' : 'input swipe 900 900 150 900 200'); await wait(2500); ok = seen(); }
  shot('08-widget');
  if (!ok) throw new Error('위젯이 안 보인다');
});
await check('위젯의 학습을 누르면 그 학습이 열린다', async () => {
  tapText('text="1장 함수"');
  await until('앱', mine);
  await wait(2500);
  await has('얼마나 진행하셨나요');
  shot('09-slot');
  sh('input keyevent BACK');
  await until('닫힘', async () => !(await page.locator('[role=dialog]').count()));
});
await check('시작 전 알림이 학습 이름을 알려 준다', async () => {
  sh('input keyevent HOME');
  await wait(1000);
  const id = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('curriculum-routine-react-v21')); return s.slots.filter((x) => x.status === 'PLANNED').sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)[1].id; });
  sh(`am broadcast -a ${PKG}.SOON --es id ${id} -n ${PKG}/.Alarms`);
  await until('알림', () => /에 시작해요/.test(sh('dumpsys notification --noredact')));
  sh('cmd statusbar expand-notifications');
  await wait(1500);
  shot('10-soon');
  sh('cmd statusbar collapse');
  start();
  await wait(1000);
});
await check('집중을 시작하면 남은 시간이 알림 창에 보인다', async () => {
  await click('button:has-text("집중 시작")');
  await page.locator('[role=timer]').waitFor();
  await wait(2000);
  shot('11-focus');
  await until('예약', () => sh('dumpsys alarm').includes(`${PKG}.DONE`));
  sh('cmd statusbar expand-notifications');
  await wait(1500);
  shot('12-timer');
  sh('cmd statusbar collapse');
  if (!sh('dumpsys notification --noredact').includes('집중하는 중')) throw new Error('알림 없음');
});
await check('앱을 껐다 켜도 타이머가 이어진다', async () => {
  await reopen();
  await has('집중 화면 보기');
  await click('text=집중 화면 보기');
  const t = await page.locator('[role=timer]').innerText();
  if (!/^2[89]:/.test(t)) throw new Error(t);
  return t;
});
await check('다른 앱을 보는 동안 끝나면 알려 준다', async () => {
  sh('input keyevent HOME');
  await wait(1000);
  sh(`date ${d}1031${y}.00`); // 31분이 지난 것처럼
  sh(`am broadcast -a ${PKG}.DONE -n ${PKG}/.Alarms`);
  await until('알림', () => sh('dumpsys notification --noredact').includes('예정한 시간을 채웠어요'));
  sh('cmd statusbar expand-notifications');
  await wait(1500);
  shot('13-done');
  // 남은 시간이 계속 바뀌는 동안에는 알림 창을 읽을 수 없어, 알림과 같은 주소로 연다
  sh('cmd statusbar collapse');
  sh(`am start -a android.intent.action.VIEW -d 'routine:?focus=1' -n ${PKG}/.MainActivity`);
  await until('앱', mine);
  await wait(2500);
  await reopen(); // 시계를 건너뛰면 시험 도구의 연결이 끊긴다
  await has('집중 화면 보기');
  await click('text=집중 화면 보기');
  await page.locator('[role=timer]').waitFor();
  await wait(800);
  shot('14-over');
});
await check('마치고 기록하면 집중 시간과 위젯이 바뀐다', async () => {
  await click('text=마치고 기록');
  await wait(500);
  shot('15-record');
  await click('text=결과 기록하기');
  await has('1일');
  const sum = await page.locator('section[aria-label="오늘 요약"]').innerText();
  if (!/3[0-9]분/.test(sum)) throw new Error(sum);
  if (sh('dumpsys notification --noredact').split('Archive')[0].includes('집중하는 중')) throw new Error('타이머 알림이 남았다');
  await wait(7000);
  shot('16-after');
  sh('input keyevent HOME');
  await wait(1500);
  shot('17-widget-after');
  start();
  await wait(1000);
});
await check('인터넷이 끊겨도 열리고, 돌아오면 저장된다', async () => {
  await until('저장', async () => page.evaluate(() => +localStorage.getItem('curriculum-routine-base') === JSON.parse(localStorage.getItem('curriculum-routine-react-v21')).revision));
  execFileSync('adb', ['reverse', '--remove', 'tcp:8000']);
  sh('cmd connectivity airplane-mode enable');
  await reopen();
  await has('오늘 할 일');
  await click('text=바로 기록');
  await click('text=결과 기록하기');
  await wait(1500);
  shot('18-offline');
  const rev = () => page.evaluate(() => [+localStorage.getItem('curriculum-routine-base'), JSON.parse(localStorage.getItem('curriculum-routine-react-v21')).revision]);
  const [a, b] = await rev();
  if (a >= b) throw new Error('끊기지 않았다');
  sh('cmd connectivity airplane-mode disable');
  execFileSync('adb', ['reverse', 'tcp:8000', 'tcp:8000']);
  await until('저장됨', async () => { const [x, z] = await rev(); return x === z; }, 40000);
});
await check('백업 파일을 저장한다', async () => {
  await click('button[aria-label="데이터 백업 관리"]');
  await click('text=JSON 백업 내보내기');
  await until('저장 화면', () => /documentsui/i.test(focus()));
  await wait(1500);
  tapText('text="SAVE"');
  await until('내용', () => { try { return JSON.parse(sh('cat /sdcard/Download/커리큘럼* /sdcard/Documents/커리큘럼* 2>/dev/null; true')).schema === 21; } catch { return false; } });
  await until('앱', mine);
  sh('input keyevent BACK');
});
await check('처리방침을 열고 뒤로 돌아온다', async () => {
  await click('footer a:has-text("개인정보 처리방침")');
  await has('처리하는 정보');
  await wait(500);
  sh('input keyevent BACK');
  await has('오늘 할 일');
});
await check('모든 화면이 옆으로 넘치지 않는다 (글자 1.5배)', async () => {
  sh('settings put system font_scale 1.5');
  await wait(1500);
  for (const [i, n] of ['주간 시간표', '일간 보드', '계획·설정', '학습 현황', '오늘'].entries()) {
    await tab(n);
    await wait(700);
    shot(`2${i}-big`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 1) throw new Error(`${n} ${over}px`);
  }
  sh('settings put system font_scale 1.0');
});
await check('계정을 지우면 로그인 화면으로 돌아가고 위젯도 빈다', async () => {
  await click('footer button:has-text("계정 삭제")');
  await page.fill('input[aria-label="비밀번호 확인"]', pass);
  await click('text=계정 영구 삭제');
  await has('어느 기기에서든');
  await until('비움', () => /slots&quot;:\[\]/.test(sh(`run-as ${PKG} cat shared_prefs/routine.xml`)));
});
await check('자바스크립트 오류가 없다', () => {
  if (errors.length) throw new Error(errors.slice(0, 5).join(' | '));
});
await check('앱이 멈추거나 꺼지지 않았다', () => {
  const m = sh('logcat -d -b crash,main,system').match(/(FATAL EXCEPTION[^\n]*\n[^\n]*app\.curriculum\.routine[^\n]*\n[^\n]*|ANR in app\.curriculum\.routine[^\n]*)/);
  if (m) throw new Error(m[0]);
});
await device.close();
process.exit(bad ? 1 : 0);
