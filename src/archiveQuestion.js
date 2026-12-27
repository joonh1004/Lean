// Convert old multiple-choice records for practice without rewriting the source.
export function archiveQuestion(question) {
  const { prompt } = question;
  const start = prompt.lastIndexOf("①");
  if (start <= 0) return question;

  const stem = prompt.slice(0, start).trimEnd();
  const tail = prompt.slice(start);
  if (!/[?？]|시오[.]?|구하라|고르라/u.test(stem) ||
      /[?？]|시오|^\s*(?:@box |@figure |\||\(단,|\[보기\])/mu.test(tail)) {
    return question;
  }
  const marks = tail.match(/[①-⑤]/gu);
  if (marks.join("") !== "①②③④⑤") return question;
  const choices = tail.split(/[①-⑤]/u).slice(1).map(value => value.trim());
  if (choices.some(value => !value)) return question;

  const raw = (question.answer ?? "").trim();
  const selected = raw.match(/^([①-⑤])\s*(.*)$/su);
  let answer = raw;
  if (selected) {
    answer = selected[2] || choices[marks.indexOf(selected[1])];
  } else if (/^[1-5]번?$/u.test(raw)) {
    // Bare digits can also be the actual numeric value of an answer.
    const isValue = choices.some(value => value.replaceAll("$", "").trim() === raw);
    if (!isValue) answer = choices[Number(raw[0]) - 1];
  }
  return { ...question, prompt: stem, answer };
}
