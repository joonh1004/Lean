const database = "lean-scan-drafts";
const table = "queues";

function conflict() {
  return Object.assign(new Error("다른 탭에서 임시 저장한 내용이 있습니다."), {
    code: "conflict",
  });
}

export function createDraftStore(owner) {
  if (typeof owner !== "string" || !owner.trim())
    throw new TypeError("Missing owner");
  let db, opening, revision;
  let writes = Promise.resolve();
  let closed = false;

  function close() {
    closed = true;
    // Already-created transactions finish before IndexedDB closes the connection.
    db?.close();
  }

  function connect() {
    return (opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(table);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        db.onversionchange = close;
        if (closed) db.close();
        resolve();
      };
    }));
  }

  function transact(write, snapshot) {
    return new Promise((resolve, reject) => {
      if (closed) throw new Error("Draft store closed");
      if (write && revision === undefined)
        throw new Error("Read drafts before writing");

      // Open synchronously, including during pagehide. Overlapping transactions
      // run in creation order, and only a successful commit advances revision.
      const tx = db.transaction(table, write ? "readwrite" : "readonly");
      const store = tx.objectStore(table);
      let nextRevision, result, failure;
      tx.onabort = () =>
        reject(failure ?? tx.error ?? new Error("Draft transaction aborted"));
      tx.oncomplete = () => {
        revision = nextRevision;
        resolve(result);
      };
      const request = store.get(owner);
      request.onsuccess = () => {
        const row = request.result;
        nextRevision = row?.revision ?? 0;
        if (!write) {
          result = row?.snapshot ?? null;
          return;
        }
        if (nextRevision !== revision) {
          failure = conflict();
          tx.abort();
          return;
        }
        try {
          store.put({ revision: ++nextRevision, snapshot }, owner);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  }

  return {
    async read() {
      if (closed) throw new Error("Draft store closed");
      if (!db) await connect();
      const snapshot = await transact(false);
      for (const item of snapshot?.items ?? []) {
        const saved = item.job?.savedFile;
        if (!saved) continue;
        item.job.file = new File([saved.bytes], saved.name, saved.options);
        delete item.job.savedFile;
      }
      return snapshot;
    },
    write({ items, selected, batch }) {
      const snapshot = structuredClone({ items, selected, batch });
      return enqueue(async () => {
        // WebKit can reject Blob and File persistence for picker files.
        for (const item of snapshot.items) {
          const file = item.job?.file;
          if (!file) continue;
          item.job.savedFile = {
            bytes: await file.arrayBuffer(),
            name: file.name,
            options: { type: file.type, lastModified: file.lastModified },
          };
          delete item.job.file;
        }
        return transact(true, snapshot);
      });
    },
    clear() {
      // Keep the version even when empty so stale tabs cannot restore old work.
      return enqueue(() => transact(true, null));
    },
    close,
  };

  function enqueue(work) {
    const result = writes.then(work);
    writes = result.catch(() => {});
    return result;
  }
}
