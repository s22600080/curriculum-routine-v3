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
