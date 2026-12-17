import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/main.jsx";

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
