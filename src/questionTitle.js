const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

export function textbookFolder(question) {
  return clean(question.textbook).normalize("NFC").replace(/\s*-\s*/g, " -") || "교재 미지정";
}

function sourceParts(q) {
  const theme = clean(q?.book_theme).replace(/^(?:(?:theme|테마)[\s:：]*)+/i, "");
  const step = clean(q?.book_step).replace(/^(?:(?:step|스텝)[\s:：]*)+/i, "");
  const number = clean(q?.problem_number)
    .replace(/^(?:(?:문제|문항|no\.?|#)[\s:：]*)+/i, "")
    .replace(/[.)]$/, "").trim().replace(/(?:\s*번)+$/, "").trim();
  return {
    source: [
      clean(q?.textbook),
      theme && "Theme " + theme,
      step && "STEP " + step,
      number && number + "번",
    ].filter(Boolean).join(" · "),
    numbered: Boolean(number),
  };
}

function preview(prompt) {
  const symbols = {
    sqrt: "√", times: "×", div: "÷", cdot: "·", pm: "±", pi: "π",
    le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", infty: "∞",
    ldots: "…", cdots: "…", sin: "sin", cos: "cos", tan: "tan", log: "log",
  };
  const text = clean(prompt)
    .replace(/\\(?:begin|end)\{[^}]*\}/g, "")
    .replace(/\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\([a-zA-Z]+)/g, (_, key) => Object.hasOwn(symbols, key) ? symbols[key] : "")
    .replace(/\\[()[\],;!]|[$\\{}]/g, "")
    .replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > 40 ? chars.slice(0, 40).join("").trimEnd() + "…" : text;
}

export function questionSource(q) {
  return sourceParts(q).source;
}

export function questionTitle(q) {
  const textbook = clean(q?.textbook);
  if (textbook) return textbook.replace(/\s*-\s*/g, "-");
  const { source, numbered } = sourceParts(q);
  if (numbered) return source;
  return [source, preview(q?.prompt)].filter(Boolean).join(" · ") || "문항";
}
