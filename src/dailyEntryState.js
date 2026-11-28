// DailyEntry and the problem-save controls read one snapshot of the app state.
export function createDailyEntryState() {
  let snapshot = { pending: null, session: null };
  let latestSession = null;
  let committedSession = null;
  const listeners = new Set();
  const isPending = () => snapshot.pending !== null;

  function publish(pending, session) {
    snapshot = { pending, session };
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    didCommitSession(session) {
      committedSession = session;
    },
    setSession(update) {
      const next = typeof update === 'function' ? update(latestSession) : update;
      if (next === latestSession) return;
      latestSession = next;
      if (!isPending()) publish(null, latestSession);
    },
    isPending,
    async run(message, action, onError) {
      if (isPending()) return;
      // A rollover may already be queued for render. Pin the session that
      // actually mounted the save button, not that uncommitted candidate.
      publish(message, committedSession);
      try {
        await action();
      } catch (error) {
        onError(error);
      } finally {
        publish(null, latestSession);
      }
    },
  };
}
