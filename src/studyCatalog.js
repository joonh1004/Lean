export const catalogKey = "lean.subjects.v1";

export function splitLesson(label) {
  const match = /^(.*) \(([^()]*)\)$/.exec(label);
  return match ? [match[1], match[2]] : [label, ""];
}

export function loadCatalog(raw, plan = {}) {
  if (raw == null) {
    // On first use only, recover names from this workspace's actual timetable.
    const rows = new Map();
    for (const label of Object.values(plan)) {
      const [subject, teacher] = splitLesson(label);
      if (!subject.trim()) continue;
      if (!rows.has(subject)) rows.set(subject, new Set());
      if (teacher) rows.get(subject).add(teacher);
    }
    return Array.from(rows, ([subject, list]) => [subject, [...list]]);
  }
  if (typeof raw !== "string") throw Error("과목 목록 형식 오류");
  const rows = JSON.parse(raw);
  const valid = (s) => typeof s === "string" && s.trim().length > 0;
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !Array.isArray(row) ||
        row.length !== 2 ||
        !valid(row[0]) ||
        !Array.isArray(row[1]) ||
        !row[1].every(valid) ||
        new Set(row[1]).size !== row[1].length,
    ) ||
    new Set(rows.map((row) => row[0])).size !== rows.length
  )
    throw Error("과목 목록 형식 오류");
  return rows;
}
