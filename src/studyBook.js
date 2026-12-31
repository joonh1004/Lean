import { loadCatalog, splitLesson } from "./studyCatalog.js";
export const days = [..."월화수목금토일"];
export const palette = [
  ["국어", "FFF0AF", "644600", "F3C744", /국어|문학|독서|화작|언매/],
  ["수학", "D7F0D6", "205531", "78BD80", /수학|미적|확률|확통|기하|대수/],
  ["영어", "FFDCD4", "872F25", "F38B78", /영어|영단어|영문/],
  ["한국사", "EDD9C9", "683D28", "B78361", /한국사/],
  [
    "사회",
    "ECDDF7",
    "593775",
    "B28ACD",
    /사회|윤리|경제|정치|지리|세계사|동아시아|사탐|생윤/,
  ],
  ["과학", "D2EDFF", "124F77", "60B9E8", /과학|물리|생명|생물|지구|화학|과탐/],
  ["기타", "E9EEF4", "405269", "93A4B8", /.*/],
];
export const tone = (s) => palette.findIndex((p) => p[4].test(s));
export function shift(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const monday = (day) =>
  shift(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
export const weekdayCols = (n = 7) =>
  days.slice(0, n).map((name, day) => ({ day, name, id: "d" + day }));
export const basic = {
  name: "기본 시간표",
  id: "base",
  cols: weekdayCols(),
  cells: {},
  rows: [
    "08:00 08:50",
    "09:00 10:15",
    "10:30 12:00",
    "12:00 13:10 점심",
    "13:10 14:30",
    "14:45 16:15",
    "16:30 18:00",
    "18:00 19:10 저녁",
    "19:10 20:40",
    "20:55 21:50",
    "22:05 22:55",
  ].map((s, i) => {
    const [start, end, rest] = s.split(" ");
    return {
      start,
      end,
      rest: !!rest,
      name: rest || i + 1 - Number(i > 3) - Number(i > 7) + "교시",
      id: "r" + i,
    };
  }),
};
export const key = (r, c) => r.id + ":" + c.id;
const text = (v) => typeof v === "string" && v.trim().length > 0;
const validId = (v) => text(v) && /^[\w-]+$/.test(v);
const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
const unique = (a) =>
  Array.isArray(a) &&
  a.length &&
  a.every((x) => obj(x) && validId(x.id) && text(x.name)) &&
  new Set(a.map((x) => x.id)).size === a.length;
const time = (v) =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function rangeError(rows) {
  for (const r of rows) {
    if (!time(r.start) || !time(r.end) || r.start >= r.end)
      return "종료 시간을 시작 시간보다 늦게 설정해 주세요.";
    const other = rows.find(
      (o) => o !== r && o.start < r.end && o.end > r.start,
    );
    if (other) return r.name + " · " + other.name + " 시간 중복";
  }
  return "";
}
function validTemplate(t) {
  return (
    obj(t) &&
    validId(t.id) &&
    text(t.name) &&
    unique(t.cols) &&
    unique(t.rows) &&
    t.rows.some((r) => !r.rest) &&
    t.rows.every((r) => typeof r.rest === "boolean") &&
    !rangeError(t.rows) &&
    t.cols.every((c) => Number.isInteger(c.day) && c.day >= -1 && c.day < 7) &&
    obj(t.cells) &&
    Object.values(t.cells).every(text)
  );
}
export function bookFrom(raw, plan = {}) {
  if (raw != null && typeof raw !== "string") throw Error();
  const data = raw == null ? null : JSON.parse(raw);
  if (raw == null || Array.isArray(data)) {
    return {
      v: 1,
      subjects: loadCatalog(raw, plan).map(([s, a]) => [s, a, tone(s)]),
      rules: [],
      templates: [],
      changes: {},
    };
  }
  if (
    typeof raw !== "string" ||
    !obj(data) ||
    data.v !== 1 ||
    !Array.isArray(data.subjects) ||
    !data.subjects.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 3 &&
        Number.isInteger(row[2]) &&
        palette[row[2]],
    ) ||
    !obj(data.changes) ||
    !Object.values(data.changes).every((v) => typeof v === "string") ||
    !Array.isArray(data.templates) ||
    !data.templates.every(validTemplate) ||
    !Array.isArray(data.rules) ||
    !data.rules.every(
      (r) =>
        obj(r) &&
        typeof r.week === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(r.week) &&
        monday(r.week) === r.week &&
        typeof r.repeat === "boolean" &&
        validTemplate(r.template),
    )
  )
    throw Error("시간표 형식 오류");
  loadCatalog(JSON.stringify(data.subjects.map(([s, a]) => [s, a])));
  return data;
}
// Each application keeps its own layout, so later edits cannot rewrite past weeks.
export function templateAt(book, week) {
  return (
    book.rules.find((r) => r.week === week || (r.repeat && r.week < week))
      ?.template || basic
  );
}
export function applyWeek(book, template, week, repeat) {
  const rules = book.rules.filter(
    (r) => r.week !== week || (!repeat && r.repeat),
  );
  rules.unshift({ week, repeat, template });
  rules.sort((a, b) => b.week.localeCompare(a.week));
  const templates = [
    template,
    ...book.templates.filter((v) => v.id !== template.id),
  ];
  return { ...book, templates, rules };
}
const weekCopyPrefix = "week-copy-";
export const isWeekCopy = (t) => t.id.startsWith(weekCopyPrefix);
export function weekView(book, plan, week) {
  const t = templateAt(book, week),
    used = new Set(),
    extra = [],
    items = {};
  const rows = t.rows.filter((r) => !r.rest);
  for (const c of t.cols) {
    const date = c.day < 0 ? null : shift(week, c.day);
    const primary =
      !isWeekCopy(t) && date && t.cols.find((v) => v.day === c.day) === c;
    rows.forEach((r, i) => {
      const slot = key(r, c),
        id = primary ? date + "." + i : week + "/" + t.id + "/" + slot;
      const value = book.changes[id] ?? plan[id] ?? t.cells[slot] ?? "";
      used.add(id);
      items[slot] = { id, value, date, r, c };
    });
  }
  for (const [id, value] of Object.entries({ ...plan, ...book.changes })) {
    if (
      value &&
      !used.has(id) &&
      (id.includes("/")
        ? id.startsWith(week + "/")
        : id.slice(0, 10) >= week && id.slice(0, 10) <= shift(week, 6))
    )
      extra.push({ id, value });
  }
  return { t, items, extra };
}
function layout(t) {
  return JSON.stringify([
    t.rows.map(({ name, start, end, rest }) => [name, start, end, rest]),
    t.cols.map(({ name, day }) => [name, day]),
  ]);
}
function slotsByTime(items) {
  const slots = new Map();
  for (const item of items) {
    const slot = `${item.c.day}/${item.r.start}/${item.r.end}`;
    if (!slots.has(slot)) slots.set(slot, []);
    slots.get(slot).push(item);
  }
  return slots;
}
export function planWeekCopy(book, plan, week, snapshotId, sourceWeek, selectedDays) {
  const source = weekView(book, plan, sourceWeek);
  const target = weekView(book, plan, week);
  const from = Object.values(source.items);
  const to = Object.values(target.items);
  const layoutChanged = layout(source.t) !== layout(target.t);
  const wholeWeek = selectedDays === null;
  const selection = new Set(Array.isArray(selectedDays) ? selectedDays : []);
  const selected = (item) => wholeWeek || (item.c.day >= 0 && selection.has(item.c.day));
  const sourceLessons = from.filter((item) => selected(item) && item.value).length;
  const targetLessons = to.filter((item) => selected(item) && item.value).length;
  const dayCounts = Array(days.length).fill(0);
  for (const item of from) {
    if (item.value && item.c.day >= 0) dayCounts[item.c.day]++;
  }
  const result = {
    sourceWeek, layoutChanged, sourceLessons, targetLessons, dayCounts,
    unmatched: 0, overwriteCount: 0, clearCount: 0, fill: null, replace: null,
  };
  if (week === sourceWeek || !sourceLessons) return result;

  if (layoutChanged && wholeWeek) {
    // Date-and-period entries belong to the old layout. Keep them readable as
    // history and give this one-off layout its own keys for later cell edits.
    const template = {
      ...source.t,
      id: weekCopyPrefix + snapshotId,
      cells: Object.fromEntries(
        Object.entries(source.items)
          .filter(([, item]) => item.value)
          .map(([slot, item]) => [slot, item.value]),
      ),
    };
    const rules = [
      { week, repeat: false, template },
      ...book.rules.filter((r) => r.week !== week || r.repeat),
    ].sort((a, b) => b.week.localeCompare(a.week));
    const changes = { ...book.changes };
    // A removed one-off rule can be the only remaining copy of a lesson.
    // Explicit entries are already retained by weekView as previous records.
    if (book.rules.some(rule => rule.week === week && !rule.repeat)) {
      for (const [slot, item] of Object.entries(target.items)) {
        if (item.value && !Object.hasOwn(plan, item.id) && !Object.hasOwn(changes, item.id)) {
          changes[week + "/previous-" + snapshotId + "/" + slot] = item.value;
        }
      }
    }
    return { ...result, replace: { ...book, rules, changes } };
  }

  const shouldCopy = (item) => selected(item) && (wholeWeek || dayCounts[item.c.day] > 0);
  const pairs = [];
  if (layoutChanged) {
    const sourceSlots = slotsByTime(from.filter(shouldCopy));
    const targetSlots = slotsByTime(to.filter(selected));
    for (const [slot, items] of sourceSlots) {
      const matches = targetSlots.get(slot);
      if (items.length === 1 && matches?.length === 1) {
        pairs.push([items[0], matches[0]]);
      } else {
        result.unmatched += items.filter((item) => item.value).length;
      }
    }
  } else {
    from.forEach((item, index) => {
      if (shouldCopy(item)) pairs.push([item, to[index]]);
    });
  }

  const filled = {};
  const replaced = {};
  let changed = false;
  let overwriteCount = 0;
  let clearCount = 0;
  for (const [{ value }, item] of pairs) {
    // With a partial time match, only place actual classes. The unmatched
    // lesson may be occupying a different slot on the destination day.
    if (result.unmatched && !value) continue;
    if (!item.value && value) filled[item.id] = value;
    const different = item.value !== value;
    if (wholeWeek || different) replaced[item.id] = value;
    if (different) {
      changed = true;
      if (item.value) {
        overwriteCount++;
        if (!value) clearCount++;
      }
    }
  }
  const count = Object.keys(filled).length;
  if (count) {
    result.fill = { count, book: { ...book, changes: { ...book.changes, ...filled } } };
  }
  if (changed && (!result.unmatched || overwriteCount > 0)) {
    result.replace = { ...book, changes: { ...book.changes, ...replaced } };
    result.overwriteCount = overwriteCount;
    result.clearCount = clearCount;
  }
  return result;
}
export function paint(value, subjects) {
  const s = splitLesson(value)[0];
  const [, bg, fg, accent] =
    palette[subjects.find((v) => v[0] === s)?.[2] ?? tone(s)];
  return {
    backgroundColor: "#" + bg,
    color: "#" + fg,
    "--accent": "#" + accent,
  };
}
