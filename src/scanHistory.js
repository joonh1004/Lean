const pageSize = 500;
const failure = "중복 여부를 확인하지 못했어요.";
const isHash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export async function photoHash(dataURL) {
  const bytes = new TextEncoder().encode(dataURL);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
}

export function createScanHistory(client, owner) {
  const known = new Set();
  const key = (hash) => `lean.scan.v1:${owner}:${hash}`;
  let database;

  async function load() {
    const hashes = new Set();
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await client.from("lean_saved_scan_hashes")
        .select("id,photo_hash")
        .eq("owner_id", owner)
        .order("id")
        .range(start, start + pageSize - 1);
      if (error || !Array.isArray(data)) throw new Error(failure);
      for (const row of data) {
        if (!isHash(row?.photo_hash)) throw new Error(failure);
        hashes.add(row.photo_hash);
      }
      if (data.length < pageSize) return hashes;
    }
  }

  return {
    async has(hash) {
      if (!owner || !isHash(hash)) throw new Error(failure);
      if (known.has(hash)) return true;
      try {
        if (globalThis.localStorage?.getItem(key(hash)) === "1") {
          known.add(hash);
          return true;
        }
      } catch {
        // Storage may be disabled. A database check is still required.
      }
      return (await this.saved(hash)) || known.has(hash);
    },
    async saved(hash) {
      for (;;) {
        const pending = database ??= load();
        try {
          const hashes = await pending;
          if (pending === database) return hashes.has(hash);
        } catch {
          if (pending === database) database = undefined;
          throw new Error(failure);
        }
      }
    },
    remember(hash) {
      if (!owner || !isHash(hash)) throw new Error(failure);
      known.add(hash);
      try {
        globalThis.localStorage?.setItem(key(hash), "1");
      } catch {
        // Keep successful scans in memory even when storage is full.
      }
    },
    refresh() {
      database = undefined;
    },
  };
}
