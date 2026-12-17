import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AiCoach, App } from "../src/main.jsx";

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
