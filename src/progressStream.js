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
        if (!event || typeof event !== "object") throw disconnected();
        if (typeof event.ticket === "string" && event.ticket) remember(event.ticket);
        if (event.error)
          throw Object.assign(Error(event.error), {
            pauseQueue: event.pauseQueue === true,
            canResume: event.canResume === true,
            keepTicket: event.keepTicket === true,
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

// A new scan may create a billed session. A lookup only sends proof of an
// existing one, even when it is the first request after reopening the app.
export async function invokeArchiveAgent(
  client, task, data, images = [], report, { ticket, onTicket } = {},
) {
  const scan = task === "scan";
  const restoring = scan && Boolean(ticket);
  async function request(resume) {
    const body = resume
      ? { task:"scan", data:{ progress:true, resume:true, ticket }, images:[] }
      : { task, data: report ? {...data, progress:true} : data, images };
    const { data: result, error } = await client.functions.invoke("lean-archive", { body });
    if (error || (scan && result?.pauseQueue === true)) {
      const info = error ? await error.context?.json?.().catch(() => null) : result;
      const status = error?.context?.status;
      const expired = resume && status === 400;
      const message = expired
        ? "기존 결과를 받을 수 없어요. 다시 변환하면 비용이 발생할 수 있어요."
        : info?.error || ([401,403].includes(status)
          ? "로그인 상태와 접근 권한을 확인해 주세요."
          : status ? "서버 응답 오류 (" + status + ")"
          : "연결이 끊겨 결과를 확인하지 못했어요.");
      throw Object.assign(Error(message), {
        pauseQueue: scan && (resume || !info || info.pauseQueue === true ||
          [401,403,429].includes(status) || (status >= 500 && info.pauseQueue !== false)),
        keepTicket: resume && !expired,
      });
    }
    if (report && result?.body?.getReader) {
      return readProgress(result, report, value => {
        if (ticket) return;
        ticket = value;
        onTicket?.(ticket);
      });
    }
    return result;
  }
  try {
    if (restoring) return await request(true);
    try {
      return await request(false);
    } catch (failure) {
      if (!scan || !ticket || !(failure.disconnected || failure.canResume)) throw failure;
      return await request(true);
    }
  } catch (failure) {
    if (scan && ticket && (failure.disconnected || failure.canResume)) {
      failure.keepTicket = true;
      failure.pauseQueue = true;
    }
    throw failure;
  }
}
