import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiCoach, App, PushSettings } from "../src/main.jsx";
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

describe("비밀번호 찾기와 이메일 인증", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    window.history.replaceState(null, "", "/");
  });

  function mockFetch(handler) {
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
      const { status = 200, body = {} } = handler(url, init) || {};
      return { ok: status < 400, status, json: async () => body };
    };
    return calls;
  }

  it("로그인 화면에서 비밀번호 찾기로 넘어가 재설정 메일을 요청한다", async () => {
    const calls = mockFetch(() => ({ body: { accepted: true, message: "재설정 메일을 보냈어요." } }));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "비밀번호를 잊으셨나요?" }));
    expect(screen.queryByLabelText(/아이디/)).toBeNull();
    await user.type(screen.getByLabelText(/인증한 이메일/), "me@example.test");
    await user.click(screen.getByRole("button", { name: "재설정 메일 보내기" }));

    expect(await screen.findByText("재설정 메일을 보냈어요.")).toBeTruthy();
    expect(calls[0]).toEqual({ url: "/api/v1/auth/password-reset/request", body: { email: "me@example.test" } });
  });

  it("가입 화면의 이메일은 선택이고, 입력하면 가입 요청에 함께 보낸다", async () => {
    const calls = mockFetch(() => ({ status: 422, body: { message: "입력 값을 다시 확인해 주세요." } }));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "계정이 없나요? 가입하기" }));
    expect(screen.getByLabelText(/이메일/).required).toBe(false);
    await user.type(screen.getByLabelText(/아이디/), "alice");
    await user.type(screen.getByLabelText(/^비밀번호/), "password-123");
    await user.type(screen.getByLabelText(/이메일/), "alice@example.test");
    await user.click(screen.getByRole("button", { name: "가입하고 시작하기" }));

    await screen.findByText("입력 값을 다시 확인해 주세요.");
    expect(calls[0].url).toBe("/api/v1/auth/register");
    expect(calls[0].body).toEqual({ username: "alice", password: "password-123", email: "alice@example.test" });
  });

  it("이메일 없이 가입하면 email 필드를 보내지 않는다", async () => {
    const calls = mockFetch(() => ({ status: 422, body: { message: "x" } }));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "계정이 없나요? 가입하기" }));
    await user.type(screen.getByLabelText(/아이디/), "bob");
    await user.type(screen.getByLabelText(/^비밀번호/), "password-123");
    await user.click(screen.getByRole("button", { name: "가입하고 시작하기" }));

    await screen.findByText("x");
    expect(calls[0].body).toEqual({ username: "bob", password: "password-123" });
  });

  it("재설정 링크로 열면 새 비밀번호 화면을 보여주고, 주소창에서 토큰을 지운다", async () => {
    const token = "r".repeat(43);
    window.history.replaceState(null, "", "/#reset=" + token);
    const calls = mockFetch(() => ({ body: { changed: true } }));
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/새 비밀번호를 정해 주세요/)).toBeTruthy();
    expect(window.location.hash).toBe("");
    expect(screen.queryByLabelText(/아이디/)).toBeNull();

    await user.type(screen.getByLabelText(/새 비밀번호/), "brand-new-pass-1");
    await user.click(screen.getByRole("button", { name: "새 비밀번호로 바꾸기" }));

    expect(await screen.findByText("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.")).toBeTruthy();
    expect(calls[0]).toEqual({ url: "/api/v1/auth/password-reset/confirm", body: { token, new_password: "brand-new-pass-1" } });
    expect(screen.getByRole("button", { name: "로그인" })).toBeTruthy();
  });

  it("재설정에 실패하면 서버 메시지를 보여주고 화면에 머문다", async () => {
    window.history.replaceState(null, "", "/#reset=" + "e".repeat(43));
    mockFetch(() => ({ status: 400, body: { message: "링크가 만료됐거나 이미 사용됐어요." } }));
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByLabelText(/새 비밀번호/), "brand-new-pass-1");
    await user.click(screen.getByRole("button", { name: "새 비밀번호로 바꾸기" }));

    expect((await screen.findByRole("alert")).textContent).toBe("링크가 만료됐거나 이미 사용됐어요.");
    expect(screen.getByRole("button", { name: "새 비밀번호로 바꾸기" })).toBeTruthy();
  });

  it("인증 링크로 열면 토큰을 서버에 보내고 결과를 로그인 화면에 안내한다", async () => {
    const token = "v".repeat(43);
    window.history.replaceState(null, "", "/#verify=" + token);
    const calls = mockFetch(() => ({ body: { verified: true } }));
    render(<App />);

    expect(await screen.findByText("이메일 인증이 끝났어요.")).toBeTruthy();
    expect(calls[0]).toEqual({ url: "/api/v1/auth/email/verify", body: { token } });
    expect(window.location.hash).toBe("");
  });

  it("인증 링크가 만료됐으면 서버 메시지를 안내한다", async () => {
    window.history.replaceState(null, "", "/#verify=" + "x".repeat(43));
    mockFetch(() => ({ status: 400, body: { message: "링크가 만료됐어요." } }));
    render(<App />);

    expect(await screen.findByText("링크가 만료됐어요.")).toBeTruthy();
  });

  it("형식이 다른 해시는 무시한다", () => {
    window.history.replaceState(null, "", "/#reset=short");
    const calls = mockFetch(() => ({}));
    render(<App />);

    expect(screen.getByRole("button", { name: "로그인" })).toBeTruthy();
    expect(calls).toHaveLength(0);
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

  function mockServer({ enabled = true, subscribeStatus = 201, subscribeMessage = "" } = {}) {
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
      if (url === "/api/v1/push/config") return { ok: true, json: async () => ({ enabled, public_key: enabled ? PUBLIC_KEY : null }) };
      if (url === "/api/v1/push/subscribe" && init.method === "POST") {
        return { ok: subscribeStatus < 400, status: subscribeStatus, json: async () => (subscribeMessage ? { message: subscribeMessage } : {}) };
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

describe("AI 코치", () => {
  const originalFetch = globalThis.fetch;
  const HASH = "h".repeat(64);
  const SUMMARY = { today: "2026-12-18", last_14_days: { total_planned_min: 120, total_done_min: 60 }, tasks: [{ label: "학습1" }] };

  function mockServer(overrides = {}) {
    const state = { enabled: true, consented: false, remaining: 5, ...overrides };
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      const method = init.method || "GET";
      const body = init.body ? JSON.parse(init.body) : null;
      calls.push({ url, method, body });
      const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
      if (url === "/api/v1/ai/status") return reply(200, { enabled: state.enabled, consented: state.consented, consent_version: 1, remaining_today: state.remaining });
      if (url === "/api/v1/ai/consent" && method === "POST") {
        state.consented = true;
        return reply(200, { consented: true });
      }
      if (url === "/api/v1/ai/consent" && method === "DELETE") {
        state.consented = false;
        return reply(200, { consented: false });
      }
      if (url === "/api/v1/ai/preview") return reply(200, { summary: SUMMARY, summary_hash: HASH });
      if (url === "/api/v1/ai/coach") {
        if (state.coachStatus) return reply(state.coachStatus, { message: state.coachMessage });
        state.remaining -= 1;
        return reply(200, { advice: "복습을 먼저 하세요.", remaining_today: state.remaining });
      }
      return reply(404, {});
    };
    return { calls, state };
  }

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("서버에 코치가 설정되지 않았으면 안내만 보여 준다", async () => {
    mockServer({ enabled: false });
    render(<AiCoach />);
    expect(await screen.findByText(/아직 설정되지 않았어요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /물어보기/ })).toBeNull();
  });

  it("동의 전에는 무엇이 전송되는지 알리고, 동의해야 쓸 수 있다", async () => {
    const { calls } = mockServer();
    const user = userEvent.setup();
    render(<AiCoach />);

    expect(await screen.findByText(/Anthropic\(미국\)/)).toBeTruthy();
    expect(screen.getByText(/이름 없이 분 단위 숫자만/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "보낼 내용 미리보기" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "동의하고 시작하기" }));

    expect(await screen.findByRole("button", { name: "보낼 내용 미리보기" })).toBeTruthy();
    expect(calls.find((c) => c.url === "/api/v1/ai/consent").body).toEqual({ version: 1 });
  });

  it("미리보기를 확인한 내용으로만 코치에게 보내고, 이름은 기본으로 보내지 않는다", async () => {
    const { calls } = mockServer({ consented: true });
    const user = userEvent.setup();
    render(<AiCoach />);

    await user.type(await screen.findByLabelText(/궁금한 점/), "시험이 2주 남았어요");
    expect(screen.queryByRole("button", { name: /이 내용으로 코치에게/ })).toBeNull(); // 미리보기 전에는 보낼 수 없다
    await user.click(screen.getByRole("button", { name: "보낼 내용 미리보기" }));

    const shown = await screen.findByLabelText("전송할 내용");
    expect(shown.textContent).toContain('"label": "학습1"');
    await user.click(screen.getByRole("button", { name: "이 내용으로 코치에게 물어보기" }));

    expect((await screen.findByLabelText("코치의 조언")).textContent).toBe("복습을 먼저 하세요.");
    expect(screen.getByText(/AI가 만든 조언이에요/)).toBeTruthy();
    expect(calls.find((c) => c.url === "/api/v1/ai/preview").body).toEqual({ include_titles: false });
    expect(calls.find((c) => c.url === "/api/v1/ai/coach").body).toEqual({ include_titles: false, summary_hash: HASH, question: "시험이 2주 남았어요" });
    expect(screen.getByText(/오늘 남은 횟수: 4회/)).toBeTruthy();
  });

  it("이름 포함을 바꾸면 이전 미리보기를 지워서 다시 확인하게 한다", async () => {
    const { calls } = mockServer({ consented: true });
    const user = userEvent.setup();
    render(<AiCoach />);

    await user.click(await screen.findByRole("button", { name: "보낼 내용 미리보기" }));
    await screen.findByLabelText("전송할 내용");
    await user.click(screen.getByLabelText(/이름도 함께 보내기/));

    expect(screen.queryByLabelText("전송할 내용")).toBeNull();
    await user.click(screen.getByRole("button", { name: "보낼 내용 미리보기" }));
    await screen.findByLabelText("전송할 내용");
    expect(calls.filter((c) => c.url === "/api/v1/ai/preview").map((c) => c.body)).toEqual([{ include_titles: false }, { include_titles: true }]);
  });

  it("데이터가 바뀌어 거절되면 서버 메시지를 보여 주고 미리보기를 다시 요구한다", async () => {
    mockServer({ consented: true, coachStatus: 409, coachMessage: "학습 데이터가 바뀌었어요. 보낼 내용을 다시 확인해 주세요." });
    const user = userEvent.setup();
    render(<AiCoach />);

    await user.click(await screen.findByRole("button", { name: "보낼 내용 미리보기" }));
    await user.click(await screen.findByRole("button", { name: "이 내용으로 코치에게 물어보기" }));

    expect(await screen.findByText("학습 데이터가 바뀌었어요. 보낼 내용을 다시 확인해 주세요.")).toBeTruthy();
    expect(screen.queryByLabelText("전송할 내용")).toBeNull();
    expect(screen.queryByLabelText("코치의 조언")).toBeNull();
  });

  it("오늘 횟수를 다 쓰면 보내기 버튼이 비활성화된다", async () => {
    mockServer({ consented: true, remaining: 0 });
    const user = userEvent.setup();
    render(<AiCoach />);

    await user.click(await screen.findByRole("button", { name: "보낼 내용 미리보기" }));
    expect((await screen.findByRole("button", { name: "이 내용으로 코치에게 물어보기" })).disabled).toBe(true);
  });

  it("동의를 철회하면 다시 동의 화면으로 돌아간다", async () => {
    const { calls } = mockServer({ consented: true });
    const user = userEvent.setup();
    render(<AiCoach />);

    await user.click(await screen.findByRole("button", { name: "동의 철회" }));

    expect(await screen.findByRole("button", { name: "동의하고 시작하기" })).toBeTruthy();
    expect(calls.some((c) => c.method === "DELETE" && c.url === "/api/v1/ai/consent")).toBe(true);
  });
});
