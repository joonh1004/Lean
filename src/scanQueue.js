export function canRetryScan(item) {
  const { draft } = item;
  return Boolean(
    item.status === "failed" &&
    !item.ticket &&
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
  // Only a successful retry of this specific photo may release an error hold.
  // A manual pause (including an older snapshot without a cause) has no ID.
  let pausedBy = null;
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
      if (error?.pauseQueue === true && pending.size && !paused) setPaused(true, id);
    }
    active = null;
    if (disposed) return false;
    update(id, status, result);
    if (paused && pausedBy === id && status === "ready" && result?.status === "ready")
      setPaused(false);
    drain();
    return !(status === "failed" && result?.pauseQueue === true);
  }

  function drain() {
    if (active || paused || disposed || !pending.size) return;
    const [id, job] = pending.entries().next().value;
    pending.delete(id);
    void start(id, job);
  }

  function setPaused(value, cause = null) {
    if (disposed || (paused === value && pausedBy === cause)) return;
    paused = value;
    pausedBy = cause;
    for (const id of [...pending.keys()]) {
      if (disposed || paused !== value) return;
      if (pending.has(id)) notifyPending(id);
    }
    if (!paused) drain();
  }

  function notifyPending(id) {
    if (paused && pausedBy != null) update(id, "paused", pausedBy);
    else update(id, paused ? "paused" : "waiting");
  }

  return {
    add(id, job) {
      if (disposed || pending.has(id) || (active && active.id === id))
        return false;
      pending.set(id, job);
      notifyPending(id);
      drain();
      return true;
    },
    retry(id, job) {
      if (disposed || active || pending.has(id)) return false;
      // Run this photo first without lifting the hold while it is in flight.
      return start(id, job);
    },
    pause(cause = null) {
      setPaused(true, cause);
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
