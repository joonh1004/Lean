import test from "node:test";
import assert from "node:assert/strict";
import { archiveQuestion } from "../src/archiveQuestion.js";

test("old answer indices follow their option content without changing the source", () => {
  const stem = "값은?\n(가) 조건\n(나) 조건";
  const prompt = stem + "\n① 6　② 8 ③ 10 ④ 12 ⑤ 14";
  for (const answer of ["3", "③", "③ 10", "10"]) {
    const source = Object.freeze({ prompt, answer, stars: 2 });
    const converted = archiveQuestion(source);
    assert.deepEqual(converted, { prompt: stem, answer: "10", stars: 2 });
    assert.equal(archiveQuestion(converted), converted);
  }
});

test("numbered steps, tables and statements survive the conversion", () => {
  const stem = "① 읽기 ② 계산하기\n옳은 것은?\n@box ㄱ. 보기 ㄴ. 보기\n| 값 | 수 |";
  const prompt = stem + "\n① ㄱ\n② ㄴ\n③ ㄱ, ㄴ\n④ ㄷ\n⑤ ㄹ";
  assert.deepEqual(archiveQuestion({ prompt, answer: "3" }), { prompt: stem, answer: "ㄱ, ㄴ" });
  const other = { prompt: "① 조건 ② 조건 ③ 조건 ④ 조건 ⑤ 조건\n답은?", answer: "2" };
  assert.equal(archiveQuestion(other), other);
});
