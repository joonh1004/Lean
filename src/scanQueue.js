// Map insertion order is the FIFO order. Only queued entries can be removed.
export function createScanQueue({ process, update }) {
  const pending = new Map();
  let active = null;
  let paused = false;
  let disposed = false;

  async function drain() {
    if (active || paused || disposed || !pending.size) return;
    const [id, job] = pending.entries().next().value;
    pending.delete(id);
    active = { id };
    update(id, "running");
    if (disposed) return;
    let status = "ready";
    let result;
    try {
      result = await process(job, id);
    } catch (error) {
      status = "failed";
      result = error;
    }
    active = null;
    if (disposed) return;
    update(id, status, result);
    void drain();
  }

  function setPaused(value) {
    if (disposed || paused === value) return;
    paused = value;
    for (const id of [...pending.keys()]) {
      if (disposed || paused !== value) return;
      if (pending.has(id)) update(id, value ? "paused" : "waiting");
    }
    if (!paused) void drain();
  }

  return {
    add(id, job) {
      if (disposed || pending.has(id) || (active && active.id === id))
        return false;
      pending.set(id, job);
      update(id, paused ? "paused" : "waiting");
      void drain();
      return true;
    },
    pause() {
      setPaused(true);
    },
    resume() {
      setPaused(false);
    },
    remove(id) {
      return pending.delete(id);
    },
    dispose() {
      disposed = true;
      pending.clear();
      active = null;
    },
  };
}
