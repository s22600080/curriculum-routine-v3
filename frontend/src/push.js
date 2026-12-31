// Web Push 구독 도우미. 브라우저 API만 다루고 화면은 모르게 둔다.

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

// 서버가 주는 공개키(base64url)를 PushManager가 요구하는 바이트 배열로 바꾼다.
export function urlBase64ToUint8Array(value) {
  const padded = value + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.ready;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  return (await registration()).pushManager.getSubscription();
}

// 구독을 만들고 서버에 등록한다. 서버 등록이 실패하면 브라우저 구독도 되돌려서 어긋난 상태를 남기지 않는다.
export async function enablePush({ publicKey, authHeaders }) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };
  const reg = await registration();
  let subscription = await reg.pushManager.getSubscription();
  const created = !subscription;
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  const response = await fetch('/api/v1/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (created) await subscription.unsubscribe().catch(() => {});
    return { ok: false, reason: 'server', message: typeof body.message === 'string' ? body.message : '' };
  }
  return { ok: true };
}

export async function disablePush({ authHeaders }) {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: true };

  // 서버에서 먼저 구독을 지운다. 실패했는데 브라우저 구독만 끊으면
  // 사용자는 알림을 껐다고 생각하지만 서버에는 발송 대상이 남는다.
  let response;
  try {
    response = await fetch('/api/v1/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch {
    return { ok: false, reason: 'network', message: '서버에 연결하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.' };
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    return {
      ok: false,
      reason: 'server',
      message: typeof body.message === 'string' ? body.message : '서버에서 알림 구독을 해지하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    };
  }

  const removed = await subscription.unsubscribe().catch(() => false);
  if (!removed) {
    return { ok: false, reason: 'browser', message: '서버 발송은 중단했지만 브라우저 구독을 정리하지 못했어요. 다시 시도해 주세요.' };
  }
  return { ok: true };
}
