export async function readProgress(response, report, remember) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "",
    highest = 0;
  const disconnected = () =>
    Object.assign(Error("연결이 끊겨 결과를 확인하지 못했어요."), {
      pauseQueue: true,
      disconnected: true,
    });
  try {
    while (true) {
      let timer;
      const stalled = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(disconnected());
          void reader.cancel().catch(() => {});
        }, 25000);
      });
      const { value, done } = await Promise.race([reader.read(), stalled])
        .catch(() => {
          throw disconnected();
        })
        .finally(() => clearTimeout(timer));
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (line.startsWith(":")) {
          report(highest);
          continue;
        }
        if (!line.startsWith("data:")) continue;
        let event;
        try {
          event = JSON.parse(line.slice(5));
        } catch {
          throw disconnected();
        }
        if (typeof event.ticket === "string") remember(event.ticket);
        if (event.error)
          throw Object.assign(Error(event.error), {
            pauseQueue: event.pauseQueue === true,
          });
        if (event.result) return event.result;
        if ([40, 55, 70, 85, 95].includes(event.progress)) {
          highest = Math.max(highest, event.progress);
          report(highest);
        }
      }
      if (done) throw disconnected();
    }
  } finally {
    reader.releaseLock();
  }
}
