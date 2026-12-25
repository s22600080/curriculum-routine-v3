const form = document.getElementById('form'), said = document.getElementById('said');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!confirm('계정과 모든 학습 기록을 영구 삭제할까요?')) return;
  const button = form.querySelector('button'), { username, password } = Object.fromEntries(new FormData(form));
  const ask = async (path, method, body, token) => {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof b.message === 'string' ? b.message : '처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
    return b;
  };
  button.disabled = true;
  said.textContent = '지우는 중…';
  try {
    const { token } = await ask('/api/v1/auth/login', 'POST', { username: username.trim(), password });
    await ask('/api/v1/auth/account', 'DELETE', { password }, token);
    if (localStorage.getItem('curriculum-routine-user') === username.trim().toLowerCase()) Object.keys(localStorage).filter((k) => k.startsWith('curriculum-routine')).forEach((k) => localStorage.removeItem(k));
    form.reset();
    said.textContent = '계정과 모든 기록을 지웠어요.';
  } catch (err) {
    said.textContent = err instanceof TypeError ? '서버에 연결하지 못했어요.' : err.message;
  }
  button.disabled = false;
});
