import test from "node:test";
import assert from "node:assert/strict";
import { questionTitle, questionSource, textbookFolder } from "../src/questionTitle.js";

test("keeps the textbook title separate from source metadata", () => {
  const q = { textbook: " 시발점 ", book_theme: "1~6", book_step: 2, problem_number: 6, prompt: "본문" };
  assert.equal(questionTitle(q), "시발점");
  assert.equal(questionSource(q), "시발점 · Theme 1~6 · STEP 2 · 6번");
});

test("does not repeat labels or drop leading zeros", () => {
  const q = { book_theme: "THEME 1~6", book_step: "step2", problem_number: "문제 006번" };
  assert.equal(questionTitle(q), "Theme 1~6 · STEP 2 · 006번");
  assert.equal(questionTitle({ problem_number: "6번." }), "6번");
  assert.equal(questionTitle({ book_theme: "테마 2", book_step: "스텝 1", problem_number: 0 }),
    "Theme 2 · STEP 1 · 0번");
});

test("a textbook title never appends the prompt", () => {
  const q = { textbook: "교재", book_step: null, problem_number: "  ",
    prompt: "  다음\n$\\frac{1}{2} \\times \\sqrt{3}$의 값을 구하시오. " };
  assert.equal(questionTitle(q), "교재");
  assert.equal(questionTitle({...q,textbook:"시발점 -공통수학1"}), "시발점-공통수학1");
  assert.equal(questionSource(q), "교재");
  assert.equal(questionTitle({ prompt: "\\(x \\leq 2\\)" }), "x ≤ 2");
});

test("truncates long text without breaking a surrogate pair", () => {
  const prefix = "가".repeat(39) + "📖";
  assert.equal(questionTitle({ prompt: prefix + "나다" }), prefix + "…");
});

test("empty values leave neither separators nor placeholder source text", () => {
  assert.equal(questionTitle({ textbook: "교재" }), "교재");
  assert.equal(questionTitle({ textbook: " ", prompt: "\n" }), "문항");
  assert.equal(questionTitle(null), "문항");
  assert.equal(questionSource({ prompt: "본문" }), "");
});

test("folder names reconcile spacing without losing book volume numbers", () => {
  for (const textbook of ["시발점-공통수학1", "시발점 - 공통수학1", " 시발점 -공통수학1 "]) {
    assert.equal(textbookFolder({ textbook }), "시발점 -공통수학1");
  }
  assert.equal(textbookFolder({ textbook: null }), "교재 미지정");
  assert.equal(textbookFolder({ textbook: "시발점-공통수학2" }), "시발점 -공통수학2");
});
