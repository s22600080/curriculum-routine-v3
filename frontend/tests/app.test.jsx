import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, PushSettings } from "../src/main.jsx";
import { urlBase64ToUint8Array } from "../src/push.js";

describe("로그인 화면", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("초기 화면에서 로그인 입력과 개인정보 방침 링크를 제공한다", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "커리큘럼 루틴" })).toBeTruthy();
    expect(screen.getByLabelText(/아이디/).required).toBe(true);
    expect(screen.getByLabelText(/비밀번호/).required).toBe(true);
    expect(screen.getByRole("link", { name: "개인정보 처리방침" }).getAttribute("href")).toBe(
      "/privacy.html",
    );
  });

  it("가입 화면으로 전환하면 가입 안내와 새 계정 버튼을 보여준다", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "계정이 없나요? 가입하기" }));

    expect(screen.getByText("새 계정을 만들고 학습 계획을 시작하세요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "가입하고 시작하기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "이미 계정이 있나요? 로그인" })).toBeTruthy();
  });
});

describe("복구 코드", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    window.localStorage.clear();
  });
  const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 401, json: async () => body });

  it("가입하면 코드를 보여 주고, 적었다고 한 뒤에 들어간다", async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn(async (url) => (String(url).endsWith("/register") ? reply({ token: "tok", recovery_code: "ABCDE-FGHJK-MNPQR-STVWX" }) : reply({ data: null })));
    render(<App />);
    await user.click(screen.getByRole("button", { name: "계정이 없나요? 가입하기" }));
    await user.type(screen.getByLabelText(/아이디/), "tester");
    await user.type(screen.getByLabelText(/비밀번호/), "password-1");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "가입하고 시작하기" }));
    expect(await screen.findByText("ABCDE-FGHJK-MNPQR-STVWX")).toBeTruthy();
    expect(Object.values({ ...window.localStorage })).not.toContain("tok");
    await user.click(screen.getByRole("button", { name: "적어 뒀어요. 시작하기" }));
    expect(Object.values({ ...window.localStorage })).toContain("tok");
  });

  it("코드로 비밀번호를 바꾸고, 틀리면 까닭을 알려 준다", async () => {
    const user = userEvent.setup();
    let good = false;
    globalThis.fetch = vi.fn(async () => (good ? reply({ token: "t2", recovery_code: "NEWNE-WNEWN-EWNEW-NEWNE" }) : reply({ message: "아이디 또는 복구 코드가 맞지 않아요." }, false)));
    render(<App />);
    await user.click(screen.getByRole("button", { name: "비밀번호를 잊었나요?" }));
    await user.type(screen.getByLabelText(/아이디/), "tester");
    await user.type(screen.getByLabelText(/복구 코드/), "abcde fghjk mnpqr stvwx");
    await user.type(screen.getByLabelText(/새 비밀번호/), "password-2");
    await user.click(screen.getByRole("button", { name: "비밀번호 바꾸기" }));
    expect((await screen.findByRole("alert")).textContent).toContain("복구 코드가 맞지 않아요");
    good = true;
    await user.click(screen.getByRole("button", { name: "비밀번호 바꾸기" }));
    expect(await screen.findByText("NEWNE-WNEWN-EWNEW-NEWNE")).toBeTruthy();
    const [url, init] = globalThis.fetch.mock.calls.at(-1);
    expect(url).toBe("/api/v1/auth/recover");
    expect(JSON.parse(init.body)).toEqual({ username: "tester", code: "abcde fghjk mnpqr stvwx", new_password: "password-2" });
  });
});

describe("푸시 알림 설정", () => {
  const originalFetch = globalThis.fetch;
  const PUBLIC_KEY = "BDlpQ7uXRfNAxTM88wv00nq5pny_nMly8G81HyLMADAmg7KZjeE3Y6Qno2c6Shy6p7iUBFtuD4wZNtxRUIUAfMQ";

  function stubBrowser({ permission = "default", requestResult = "granted", existing = false } = {}) {
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(async () => {
        current = null; // 실제 브라우저처럼 해지하면 구독이 사라진다
        return true;
      }),
    };
    let current = existing ? subscription : null;
    const pushManager = {
      getSubscription: vi.fn(async () => current),
      subscribe: vi.fn(async () => {
        current = subscription;
        return subscription;
      }),
    };
    const notification = { permission, requestPermission: vi.fn(async () => requestResult) };
    Object.defineProperty(window, "Notification", { configurable: true, value: notification });
    Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }) },
    });
    return { subscription, pushManager, notification };
  }

  function mockServer({ enabled = true, subscribeStatus = 201, subscribeMessage = "", deleteStatus = 200 } = {}) {
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
      if (url === "/api/v1/push/config") return { ok: true, json: async () => ({ enabled, public_key: enabled ? PUBLIC_KEY : null }) };
      if (url === "/api/v1/push/subscribe" && init.method === "POST") {
        return { ok: subscribeStatus < 400, status: subscribeStatus, json: async () => (subscribeMessage ? { message: subscribeMessage } : {}) };
      }
      if (url === "/api/v1/push/subscribe" && init.method === "DELETE") {
        return { ok: deleteStatus < 400, status: deleteStatus, json: async () => ({ message: "서버에서 구독을 해지하지 못했어요." }) };
      }
      return { ok: true, json: async () => ({}) };
    };
    return calls;
  }

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    for (const key of ["Notification", "PushManager"]) delete window[key];
    delete navigator.serviceWorker;
  });

  it("공개키를 PushManager가 받는 65바이트 배열로 바꾼다", () => {
    const bytes = urlBase64ToUint8Array(PUBLIC_KEY);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4); // 압축하지 않은 P-256 점
  });

  it("푸시를 지원하지 않는 브라우저에서는 이유를 알려 준다", async () => {
    render(<PushSettings />);
    expect(await screen.findByText(/지원하지 않아요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /알림 켜기/ })).toBeNull();
  });

  it("서버에 푸시가 설정되지 않았으면 켜기 버튼을 숨긴다", async () => {
    stubBrowser();
    mockServer({ enabled: false });
    render(<PushSettings />);
    expect(await screen.findByText(/아직 푸시 알림이 설정되지 않았어요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /알림 켜기/ })).toBeNull();
  });

  it("브라우저에서 알림을 차단했으면 안내만 보여 준다", async () => {
    stubBrowser({ permission: "denied" });
    mockServer();
    render(<PushSettings />);
    expect(await screen.findByText(/차단돼 있어요/)).toBeTruthy();
  });

  it("알림 켜기: 권한을 요청하고 구독해서 서버에 등록한다", async () => {
    const { pushManager, notification } = stubBrowser();
    const calls = mockServer();
    const user = userEvent.setup();
    render(<PushSettings />);

    await user.click(await screen.findByRole("button", { name: "이 기기에서 알림 켜기" }));

    expect(await screen.findByText("이 기기에서 알림이 켜져 있어요.")).toBeTruthy();
    expect(notification.requestPermission).toHaveBeenCalledTimes(1);
    const options = pushManager.subscribe.mock.calls[0][0];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey.length).toBe(65);
    const register = calls.find((c) => c.url === "/api/v1/push/subscribe");
    expect(register.method).toBe("POST");
    expect(register.body).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p", auth: "a" } });
  });

  it("권한을 거절하면 구독도 서버 등록도 하지 않는다", async () => {
    const { pushManager } = stubBrowser({ requestResult: "denied" });
    const calls = mockServer();
    const user = userEvent.setup();
    render(<PushSettings />);

    await user.click(await screen.findByRole("button", { name: "이 기기에서 알림 켜기" }));

    expect(await screen.findByText(/권한이 허용되지 않았어요/)).toBeTruthy();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(calls.some((c) => c.url === "/api/v1/push/subscribe")).toBe(false);
  });

  it("서버 등록이 실패하면 방금 만든 브라우저 구독을 되돌리고 서버 메시지를 보여 준다", async () => {
    const { subscription } = stubBrowser();
    mockServer({ subscribeStatus: 409, subscribeMessage: "알림을 받는 기기는 5대까지예요." });
    const user = userEvent.setup();
    render(<PushSettings />);

    await user.click(await screen.findByRole("button", { name: "이 기기에서 알림 켜기" }));

    expect(await screen.findByText("알림을 받는 기기는 5대까지예요.")).toBeTruthy();
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "이 기기에서 알림 켜기" })).toBeTruthy();
  });


  it("서버 해지가 실패하면 브라우저 구독을 유지하고 실패를 알린다", async () => {
    const { subscription, pushManager } = stubBrowser({ existing: true });
    mockServer({ deleteStatus: 503 });
    const user = userEvent.setup();
    render(<PushSettings />);

    await user.click(await screen.findByRole("button", { name: "이 기기에서 알림 끄기" }));

    expect(await screen.findByText("서버에서 구독을 해지하지 못했어요.")).toBeTruthy();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
    expect(await pushManager.getSubscription()).toBe(subscription);
  });

  it("알림 끄기: 서버에서 구독을 지우고 브라우저 구독도 해지한다", async () => {
    const { subscription } = stubBrowser({ existing: true });
    const calls = mockServer();
    const user = userEvent.setup();
    render(<PushSettings />);

    await user.click(await screen.findByRole("button", { name: "이 기기에서 알림 끄기" }));

    await screen.findByText("이 기기의 알림을 껐어요.");
    const removal = calls.find((c) => c.method === "DELETE");
    expect(removal.body).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

const STORE_KEY = "curriculum-routine-react-v21";
const TOKEN_KEY = "curriculum-routine-token";

describe("저장이 실패했을 때", () => {
  const originalFetch = globalThis.fetch;
  const doc = {
    schema: 21, revision: 3, curricula: [{ id: "c1", name: "지우면 안 되는 과목", end: "2027-01-31", color: "#4c7ef3" }],
    tasks: [], slots: [], save: 0, mode: "normal", recovery: 0,
    settings: { cap: 120, weekend: 90, start: 540, end: 1320, break: 10, max: 50, days: [0, 0, 0, 0, 0, 0, 0] },
    fixed: [], rest: {}, session: null, closed: [], ledger: [],
  };

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(STORE_KEY, JSON.stringify(doc));
    window.localStorage.setItem(TOKEN_KEY, "t");
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  it("한 번도 저장되지 않은 기록을 지우지 않고, 알리고, 스스로 다시 저장한다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let puts = 0;
    globalThis.fetch = async (url, init = {}) => {
      if (url === "/api/v1/state" && init.method === "PUT") {
        puts += 1;
        return puts === 1
          ? { ok: false, status: 500, json: async () => ({}) }
          : { ok: true, status: 200, json: async () => ({ revision: 3 }) };
      }
      if (url === "/api/v1/state") return { ok: true, status: 200, json: async () => ({ data: null }) };
      return { ok: true, status: 200, json: async () => ({}) };
    };
    render(<App />);
    expect(await screen.findByText(/아직 서버에 저장하지 못했어요/)).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(STORE_KEY)).curricula[0].name).toBe("지우면 안 되는 과목");
    await vi.advanceTimersByTimeAsync(16000);
    expect(puts).toBe(2);
    expect(screen.queryByText(/아직 서버에 저장하지 못했어요/)).toBeNull();
  });
});
