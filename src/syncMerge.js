import { decodeSnapshot } from "./syncProtocol.js";
import { defaultState } from "./quotes.js";
import { bookFrom } from "./studyBook.js";

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// If both changed the same item, the server wins. importLocal keeps the device copy.
function choose(base, local, cloud, both = () => cloud) {
  if (equal(local, cloud) || equal(local, base)) return cloud;
  if (equal(cloud, base)) return local;
  return both(base, local, cloud);
}
function rows(base = [], local = [], cloud = [], key = (row) => row.id) {
  const index = (list) => new Map(list.map((row) => [key(row), row]));
  const b = index(base),
    l = index(local),
    r = index(cloud);
  return Array.from(new Set([...r.keys(), ...l.keys()]), (id) =>
    choose(b.get(id), l.get(id), r.get(id)),
  ).filter((value) => value !== undefined);
}
function fields(base = {}, local = {}, cloud = {}, conflict) {
  const keys = new Set([...Object.keys(cloud), ...Object.keys(local)]);
  const get = (obj, k) => (Object.hasOwn(obj, k) ? obj[k] : undefined);
  return Object.fromEntries(
    Array.from(keys, (k) => [
      k,
      choose(get(base, k), get(local, k), get(cloud, k), conflict),
    ]).filter(([, v]) => v !== undefined),
  );
}
function document(base, local, cloud, empty, merge) {
  return choose(base, local, cloud, (b, l, r) => {
    if (l == null || r == null) return r;
    return JSON.stringify(
      merge(b == null ? empty : JSON.parse(b), JSON.parse(l), JSON.parse(r)),
    );
  });
}
function catalog(b, l, r) {
  const [base, local, cloud] = [b, l, r].map((raw) => bookFrom(raw));
  return JSON.stringify({
    ...cloud,
    changes: fields(base.changes, local.changes, cloud.changes),
    subjects: rows(
      base.subjects,
      local.subjects,
      cloud.subjects,
      (row) => row[0],
    ),
    templates: rows(base.templates, local.templates, cloud.templates),
    rules: rows(
      base.rules,
      local.rules,
      cloud.rules,
      (row) => row.week + "/" + row.repeat,
    ).sort(
      (x, y) =>
        y.week.localeCompare(x.week) || Number(x.repeat) - Number(y.repeat),
    ),
  });
}
export function mergeSnapshots(common, device, remote) {
  decodeSnapshot(remote);
  if (!common) return remote;
  const [b, l, r] = [common, device, remote].map((s) => JSON.parse(s));
  const result = { ...r };
  result.records = document(
    b.records,
    l.records,
    r.records,
    {},
    (base, local, cloud) => ({
      ...cloud,
      records: rows(base.records, local.records, cloud.records),
      folders: rows(base.folders, local.folders, cloud.folders),
    }),
  );
  result.quotes = document(
    b.quotes,
    l.quotes,
    r.quotes,
    defaultState(),
    (base, local, cloud) => ({
      ...cloud,
      quotes: rows(base.quotes, local.quotes, cloud.quotes),
      days: fields(base.days, local.days, cloud.days, (_, a, c) =>
        a?.completed && c && !c.completed ? a : c,
      ),
    }),
  );
  result.study = document(b.study, l.study, r.study, {}, fields);
  result.catalog = choose(b.catalog, l.catalog, r.catalog, catalog);
  result.problems = rows(b.problems, l.problems, r.problems);
  const merged = JSON.stringify(result);
  // Combined folder references or aggregate size may violate snapshot constraints.
  try {
    decodeSnapshot(merged);
    return merged;
  } catch {
    return remote;
  }
}

// One account-scoped baseline, separate from localStorage's small document quota.
// It is a cache only: the owner and digest are checked again before merging.
export async function baseline(owner, payload) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("lean-sync-baselines-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("snapshots");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        "snapshots",
        payload === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("snapshots");
      const op =
        payload === undefined ? store.get(owner) : store.put(payload, owner);
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
