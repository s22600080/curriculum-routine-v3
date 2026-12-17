import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// 서비스 워커 템플릿을 가짜 전역(self)에서 실행해 푸시 처리 코드를 확인한다.
function loadWorker() {
  const handlers = {};
  const self = {
    location: { origin: "https://app.example.test" },
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    registration: { showNotification: vi.fn(async () => {}) },
    clients: { matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => {}), claim: vi.fn() },
    skipWaiting: vi.fn(),
  };
  const source = readFileSync(join(process.cwd(), "build", "sw-template.js"), "utf8")
    .replace("__CACHE_NAME__", "curriculum-routine-test")
    .replace("__PRECACHE_URLS__", "[]");
  new Function("self", "caches", "fetch", "URL", source)(self, {}, () => {}, URL);
  return { self, handlers };
}

function pushEvent(json) {
  let pending;
  return {
    data: { json: () => (typeof json === "function" ? json() : json) },
    waitUntil: (promise) => {
      pending = promise;
    },
    done: () => pending,
  };
}

describe("서비스 워커 푸시 처리", () => {
  it("푸시를 받으면 제목·본문·태그로 알림을 띄운다", async () => {
    const { self, handlers } = loadWorker();
    const event = pushEvent({ title: "곧 시작해요", body: "선형대수 복습 · 19:30", tag: "slot-1", url: "/" });
    handlers.push(event);
    await event.done();
    const [title, options] = self.registration.showNotification.mock.calls[0];
    expect(title).toBe("곧 시작해요");
    expect(options).toMatchObject({ body: "선형대수 복습 · 19:30", tag: "slot-1", data: { url: "/" } });
  });

  it("내용이 깨졌어도 알림을 띄우고 기본 제목을 쓴다", async () => {
    const { self, handlers } = loadWorker();
    const event = pushEvent(() => {
      throw new Error("not json");
    });
    handlers.push(event);
    await event.done();
    expect(self.registration.showNotification.mock.calls[0][0]).toBe("커리큘럼 루틴");
  });

  it("외부 주소로 보내는 url은 홈으로 바꾼다", async () => {
    for (const url of ["https://evil.example/x", "//evil.example/x", "javascript:alert(1)"]) {
      const { self, handlers } = loadWorker();
      const event = pushEvent({ title: "t", url });
      handlers.push(event);
      await event.done();
      expect(self.registration.showNotification.mock.calls[0][1].data.url).toBe("/");
    }
  });

  it("알림을 누르면 열려 있는 창에 포커스를 주고, 없으면 새 창을 연다", async () => {
    const focus = vi.fn(async () => {});
    let { self, handlers } = loadWorker();
    self.clients.matchAll.mockResolvedValue([{ url: "https://app.example.test/", focus }]);
    let event = { notification: { close: vi.fn(), data: { url: "/" } }, waitUntil: (p) => (event.done = p) };
    handlers.notificationclick(event);
    await event.done;
    expect(event.notification.close).toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();

    ({ self, handlers } = loadWorker());
    event = { notification: { close: vi.fn(), data: { url: "/" } }, waitUntil: (p) => (event.done = p) };
    handlers.notificationclick(event);
    await event.done;
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://app.example.test/");
  });
});
