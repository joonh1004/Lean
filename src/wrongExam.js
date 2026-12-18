const counts = [4, 8, 13, 4, 1];

function priority(a, b) {
  return (b.wrong ?? 0) - (a.wrong ?? 0) ||
    (a.due ?? Infinity) - (b.due ?? Infinity);
}

export function planWrongExam(items) {
  const seen = new Set();
  let unrated = 0;
  let from = 1;
  const pools = counts.map((count, i) => {
    const pool = { stars: i + 1, count, from, to: from + count - 1, items: [] };
    from += count;
    return pool;
  });
  for (const item of items) {
    if (item.id == null || seen.has(item.id)) continue;
    seen.add(item.id);
    const { stars, wrong } = item;
    if (!Number.isInteger(stars) || stars < 1 || stars > pools.length) {
      unrated++;
      continue;
    }
    if (stars === 2 && !(wrong > 0)) continue;
    pools[stars - 1].items.push(item);
  }
  for (const pool of pools) pool.items.sort(priority);
  const missing = pools.map((pool) => Math.max(0, pool.count - pool.items.length));
  return { pools, missing, unrated };
}

export function examCandidates(plan) {
  return plan.pools.flatMap(({ items, count }) => items.slice(0, count * 3));
}

export function composeWrongExam(plan, ranked = []) {
  if (plan.missing.some(Boolean)) throw new Error("난이도별 문항이 부족해요.");
  const ranks = new Map();
  for (const item of ranked) {
    if (item?.id != null && !ranks.has(item.id)) ranks.set(item.id, ranks.size);
  }
  return plan.pools.flatMap(({ items, count }) => {
    if (!ranks.size) return items.slice(0, count);
    // Rank only within the same difficulty and wrong-answer group.
    return [...items].sort((a, b) =>
      Number(b.wrong > 0) - Number(a.wrong > 0) ||
      (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity) ||
      priority(a, b)
    ).slice(0, count);
  });
}
