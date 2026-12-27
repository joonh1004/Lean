export function canRetryScan(item) {
  const { draft } = item;
  return Boolean(
    item.status === "failed" &&
    draft?.photo &&
    draft.photo !== item.failedPhoto &&
    !item.edited &&
    !item.converted &&
    !draft.prompt?.trim() &&
    !draft.topic?.trim() &&
    !draft.answer?.trim() &&
    !draft.purpose?.trim()
  );
}

// Map insertion order is the FIFO order. Only queued entries can be removed.
export function createScanQueue({ process, update }) {
  const pending = new Map();
  let active = null;
  let paused = false;
  let disposed = false;

  async function start(id, job) {
    active = { id };
    update(id, "running");
    if (disposed) return false;
    let status = "ready";
    let result;
    try {
      result = await process(job, id);
    } catch (error) {
      status = "failed";
      result = error;
      if (error?.pauseQueue === true && pending.size) setPaused(true);
    }
    active = null;
    if (disposed) return false;
    update(id, status, result);
    drain();
    return !(status === "failed" && result?.pauseQueue === true);
  }

  function drain() {
    if (active || paused || disposed || !pending.size) return;
    const [id, job] = pending.entries().next().value;
    pending.delete(id);
    void start(id, job);
  }

  function setPaused(value) {
    if (disposed || paused === value) return;
    paused = value;
    for (const id of [...pending.keys()]) {
      if (disposed || paused !== value) return;
      if (pending.has(id)) update(id, value ? "paused" : "waiting");
    }
    if (!paused) drain();
  }

  return {
    add(id, job) {
      if (disposed || pending.has(id) || (active && active.id === id))
        return false;
      pending.set(id, job);
      update(id, paused ? "paused" : "waiting");
      drain();
      return true;
    },
    retry(id, job) {
      if (disposed || active || pending.has(id)) return false;
      // A manual retry runs only this photo, even if the queue is paused.
      return start(id, job);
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
