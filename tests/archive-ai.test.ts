import { handle } from "../supabase/functions/lean-archive/handler.ts";

const outputs = {
  scan: { prompt: "1+1", topic: "덧셈", answer: "2", stars: 1 },
  grade: { result: "wrong", feedback: "다시 계산하세요." },
  exam: { order: [1] },
};

type Task = keyof typeof outputs;
type AgentSession = {
  agent_id: string;
  agent: {
    model?: string;
    instructions: string;
    text: {
      format: {
        type: string;
        schema: { required: string[]; properties: Record<string, unknown> };
      };
    };
  };
  spend_control: { limit: number };
  environment: { type: string; environment_template_id?: string; network: { access: string } };
  input: { content: { type: string; image_url?: string; text?: string }[] }[];
};
const image = "data:image/jpeg;base64,/9j/";

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw Error(JSON.stringify({ actual, expected }));
  }
}

async function invoke(
  task: Task,
  access = "admin",
  scanResult: typeof outputs.scan = outputs.scan,
  agent: "ok" | "failure" | "missing-key" | "configured" | "model-read" | "wrong-project" | "no-template" = "ok",
  images: string[] = task === "scan" ? [image] : [],
  progress: boolean | { ticket: string; owner?: string } = false,
  fault?: (path: string) => Response | undefined,
) {
  const resume = typeof progress === "object" ? progress : null;
  const owner = resume?.owner ?? "tester";
  const originalFetch = globalThis.fetch;
  const originalGet = Deno.env.get;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_ANON_KEY: "test-anon",
    LEAN_MODEL: "legacy-override",
  };
  if (agent !== "missing-key") env.OPENAI_AGENT_API_KEY = "agent-test-key";
  if (agent === "configured") {
    env.LEAN_AGENT_ID = "agent_test";
    env.LEAN_AGENT_ENV_TEMPLATE_ID = "env_test";
  }
  const calls: string[] = [];
  const sessions: AgentSession[] = [];
  const sessionGate = progress && !resume && task === "scan" ? Promise.withResolvers<void>() : null;
  try {
    Deno.env.get = ((name: string) => env[name]) as typeof originalGet;
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      calls.push(url.pathname);
      if (req.url === "https://db.invalid/auth/v1/user") {
        return Response.json({ id: owner }, {
          status: access === "invalid" ? 401 : 200,
        });
      }
      if (
        url.origin === env.SUPABASE_URL &&
        url.pathname === "/rest/v1/lean_sync_workspace" &&
        url.searchParams.get("owner_id") === "eq." + owner
      ) {
        return Response.json([{ role: access }]);
      }
      if (
        url.origin === "https://api.openai.com" &&
        url.pathname.startsWith("/v1/agents")
      ) {
        equal(req.headers.get("authorization"), "Bearer agent-test-key");
        equal(req.headers.get("openai-beta"), "agents=v1");
        const injected = fault?.(url.pathname);
        if (injected) return injected;
        switch (url.pathname) {
          case "/v1/agents":
            return Response.json({
              data: agent === "wrong-project" ? [] : [{ id: "agent_test", name: "Lean Agent" }],
            });
          case "/v1/agents/environments/templates":
            return Response.json({
              data: agent === "no-template" ? [] : [{ id: "env_test", name: "Lean Environment" }],
            });
          case "/v1/agents/sessions":
            equal(req.method, "POST");
            sessions.push(await req.json());
            await sessionGate?.promise;
            if (agent === "model-read") return Response.json({error:{code:"forbidden",message:"Model requires model read access."}}, {status:403});
            return agent === "failure"
              ? new Response(null, { status: 403 })
              : Response.json({ id: "sess_test", status: "running" });
          case "/v1/agents/sessions/sess_test/turns":
            return Response.json({
              data: [{
                id: "turn_test",
                status: "completed",
                subagent_id: null,
              }],
            });
          case "/v1/agents/sessions/sess_test/items":
            return Response.json({
              data: [{
                type: "message",
                role: "assistant",
                phase: "final_answer",
                status: "completed",
                turn_id: "turn_test",
                content: [{
                  type: "output_text",
                  text: JSON.stringify(
                    task === "scan" ? scanResult : outputs[task],
                  ),
                }],
              }],
            });
        }
      }
      throw Error("Unexpected request: " + url.pathname);
    };
    const res = await handle(
      new Request("https://function.invalid", {
        method: "POST",
        headers: access === "missing" ? {} : { Authorization: "Bearer test" },
        body: JSON.stringify({
          task,
          model: "client-override",
          data: resume
            ? { progress: true, resume: true, ticket: resume.ticket }
            : { model: "nested-override", prompt: "1+1", count: 1, ...(progress ? { progress: true } : {}) },
          images,
        }),
      }),
    );
    const contentType = res.headers.get("content-type")?.split(";")[0];
    let body;
    if (contentType === "text/event-stream") {
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      const first = await reader.read();
      equal(first.value, ":ping\n\n");
      let frames = "";
      if (!resume) {
        const setup = await reader.read();
        equal(setup.value, 'data: {"progress":40}\n\n');
        sessionGate?.resolve();
        frames += setup.value;
      }
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        frames += chunk.value;
      }
      body = frames.split("\n\n").filter((frame) => frame.startsWith("data: "))
        .map((frame) => JSON.parse(frame.slice(6)));
    } else body = await res.json();
    equal(calls.includes("/v1/responses"), false);
    return {
      status: res.status,
      body,
      contentType,
      calls,
      sessions,
    };
  } finally {
    sessionGate?.resolve();
    globalThis.fetch = originalFetch;
    Deno.env.get = originalGet;
  }
}

Deno.test("opt-in scan streams confirmed stages and the original scan result", async () => {
  const { status, body, contentType, sessions } = await invoke("scan", "admin", outputs.scan, "ok", [image], true);
  equal(status, 200);
  equal(contentType, "text/event-stream");
  equal(typeof body[1].ticket, "string");
  equal(body, [
    { progress: 40 }, { progress: 55, ticket: body[1].ticket }, { progress: 70 }, { progress: 85 }, { progress: 95 },
    { result: outputs.scan },
  ]);
  equal(sessions.length, 1);
  equal(JSON.parse(sessions[0].input[0].content[0].text!), {
    model: "nested-override", prompt: "1+1", count: 1,
  });
});

Deno.test("a valid scan ticket resumes the existing session without creating a second one", async () => {
  const original = await invoke("scan", "admin", outputs.scan, "ok", [image], true);
  const { status, body, contentType, calls, sessions } = await invoke(
    "scan", "admin", outputs.scan, "ok", [], { ticket: original.body[1].ticket },
  );
  equal(status, 200);
  equal(contentType, "text/event-stream");
  equal(body, [{ progress: 85 }, { progress: 95 }, { result: outputs.scan }]);
  equal(sessions.length, 0);
  equal(calls.filter((path) => path.startsWith("/v1/")), [
    "/v1/agents/sessions/sess_test/turns",
    "/v1/agents/sessions/sess_test/items",
  ]);
});

Deno.test("tampered and other-owner scan tickets are rejected before any provider call", async () => {
  const original = await invoke("scan", "admin", outputs.scan, "ok", [image], true);
  const ticket: string = original.body[1].ticket;
  const [payload, signature] = ticket.split(".");
  const replacement = signature.startsWith("A") ? "B" : "A";
  for (const resume of [
    { ticket: payload + "." + replacement + signature.slice(1) },
    { ticket, owner: "another-owner" },
  ]) {
    const { status, body, contentType, calls } = await invoke("scan", "admin", outputs.scan, "ok", [], resume);
    equal(status, 400);
    equal(contentType, "application/json");
    equal(typeof body.error, "string");
    equal(body.pauseQueue, false);
    equal(calls.filter((path) => path.startsWith("/v1/")), []);
  }
});

Deno.test("scan tickets expire after ten minutes", async () => {
  const original = await invoke("scan", "admin", outputs.scan, "ok", [image], true);
  const now = Date.now;
  const expired = now() + 10 * 60 * 1000;
  try {
    Date.now = () => expired;
    const { status, calls } = await invoke(
      "scan", "admin", outputs.scan, "ok", [], { ticket: original.body[1].ticket },
    );
    equal(status, 400);
    equal(calls.filter((path) => path.startsWith("/v1/")), []);
  } finally {
    Date.now = now;
  }
});

Deno.test("opt-in scan sends one terminal error without reporting unfinished stages", async () => {
  const { status, body, contentType, sessions } = await invoke("scan", "admin", outputs.scan, "failure", [image], true);
  equal(status, 200);
  equal(contentType, "text/event-stream");
  equal(body, [
    { progress: 40 },
    { error: "세션 생성 실패 · 에이전트 키와 프로젝트 권한을 확인해 주세요.", pauseQueue: true },
  ]);
  equal(sessions.length, 1);
});

Deno.test("progress flag does not start a stream for unauthorized requests or other tasks", async () => {
  const unauthorized = await invoke("scan", "editor", outputs.scan, "ok", [image], true);
  equal(unauthorized.status, 403);
  equal(unauthorized.contentType, "application/json");
  equal(unauthorized.sessions.length, 0);
  const grade = await invoke("grade", "admin", outputs.scan, "ok", [], true);
  equal(grade.contentType, "application/json");
  equal(grade.body, outputs.grade);
});

for (const task of Object.keys(outputs) as Task[]) {
  Deno.test(
    task + " uses one bounded session with the saved Lean Agent",
    async () => {
      const { status, body, calls, sessions } = await invoke(task);
      equal(status, 200);
      equal(body, outputs[task]);
      equal(sessions.length, 1);
      equal(calls.filter((path) => path.startsWith("/v1/agents/sessions")), [
        "/v1/agents/sessions",
        "/v1/agents/sessions/sess_test/turns",
        "/v1/agents/sessions/sess_test/items",
      ]);
      const session = sessions[0];
      equal(session.agent_id, "agent_test");
      equal(Object.hasOwn(session, "model"), false);
      equal(session.agent.model, undefined);
      equal(session.spend_control, { limit: 500 });
      equal(session.environment, {
        type: "openai_hosted",
        network: { access: "disabled" },
        environment_template_id: "env_test",
      });
      const { instructions, text } = session.agent;
      equal(
        instructions.includes(
          {
            scan: "조건마다 @box를 붙이지 않는다",
            grade: "검산",
            exam: "오답양식",
          }[task],
        ),
        true,
      );
      equal(instructions.includes("has_visual"), false);
      equal(text.format.type, "json_schema");
      const { required, properties } = text.format.schema;
      equal(Object.hasOwn(properties, "has_visual"), false);
      equal(Object.hasOwn(properties, "visual_review"), false);
      for (const field of Object.keys(outputs[task])) {
        equal(required.includes(field), true);
      }
    },
  );
  Deno.test(
    task + " fails closed on agent errors without retry or fallback",
    async () => {
      const { status, sessions, body } = await invoke(
        task,
        "admin",
        outputs.scan,
        "failure",
      );
      equal(status, 502);
      equal(sessions.length, 1);
      equal(typeof body.error, "string");
      equal(body.pauseQueue, true);
    },
  );
}

Deno.test("without the agent key no provider request is sent", async () => {
  const { status, calls } = await invoke(
    "scan",
    "admin",
    outputs.scan,
    "missing-key",
  );
  equal(status, 503);
  equal(calls.filter((path) => path.startsWith("/v1/")), []);
});

const auth = "/auth/v1/user";
const role = "/rest/v1/lean_sync_workspace";
for (
  const [access, expected, paths] of [
    ["missing", 401, []],
    ["invalid", 401, [auth]],
    ["editor", 403, [auth, role]],
  ] as const
) {
  Deno.test(access + " cannot invoke the AI provider", async () => {
    const { status, calls } = await invoke("scan", access);
    equal(status, expected);
    equal(calls, paths);
  });
}

Deno.test("extraction uses the base rules without reading rating history", async () => {
  const { calls, sessions } = await invoke("scan");
  equal(calls.includes("/rest/v1/lean_scan_counts"), false);
  equal(sessions.length, 1);
  equal(String(sessions[0].agent.instructions).includes("낯선 양식"), true);
});

Deno.test("one agent session transcribes, computes and checks the answer separately", async () => {
  const scan = {
    prompt: "$1+2$의 값은?\n① 2\n② 3",
    topic: "덧셈",
    answer: "② 3",
    stars: 1,
  };
  const { body, sessions } = await invoke("scan", "admin", scan);
  equal(sessions.length, 1);
  equal(body, { ...scan, prompt: "$1+2$의 값은?", answer: "3" });
  const instructions = String(sessions[0].agent.instructions);
  for (const pattern of ["직접 풀고", "최종 답선지", "빈 문자열", "손글씨"]) {
    equal(instructions.includes(pattern), true);
  }
  equal(instructions.includes("인쇄된 정답만"), false);
});
Deno.test("scan keeps statements, tables and conditions before the answer list", async () => {
  const prompt =
    "옳은 것을 모두 구하시오.\n(가) 첫 조건\n(나) 둘째 조건\n@box ㄱ. 조건 1 ㄴ. 조건 2\n| x | y |\n|---|---|\n| 1 | 2 |";
  const { body } = await invoke("scan", "admin", {
    ...outputs.scan,
    prompt: prompt + "\n① ㄱ ② ㄴ ③ ㄱ, ㄴ",
    answer: "③ ㄱ, ㄴ",
  });
  equal(body.prompt, prompt);
  equal(body.answer, "ㄱ, ㄴ");
});

Deno.test("numbered conditions before the question are preserved", async () => {
  const prompt =
    "두 조건을 만족하는 값을 구하시오.\n① 양수이다.\n② 짝수이다.\n가장 작은 값은?";
  const { body } = await invoke("scan", "admin", {
    ...outputs.scan,
    prompt: prompt + " ① 1 ② 2 ③ 3 ④ 4 ⑤ 5",
  });
  equal(body.prompt, prompt);
  const withoutOptions = await invoke("scan", "admin", {
    ...outputs.scan,
    prompt,
  });
  equal(withoutOptions.body.prompt, prompt);
});

Deno.test("incomplete scans and oversized answers preserve the question without a guessed answer", async () => {
  for (const prompt of ["", "$x$ + [확인]", "[그림 확인] 길이는?", "1+1"]) {
    const { body, sessions } = await invoke("scan", "admin", {
      prompt,
      topic: "단원",
      answer: prompt === "1+1" ? "9".repeat(1501) : "3",
      stars: 9,
    });
    equal(body, { prompt, topic: "단원", answer: "", stars: null });
    equal(sessions.length, 1);
  }
});

Deno.test("scan returns the fixed rating in the same call", async () => {
  const candidate = { ...outputs.scan, stars: 5 };
  const { body, sessions } = await invoke("scan", "admin", candidate);
  equal(body, candidate);
  equal(sessions.length, 1);
  equal(String(sessions[0].agent.instructions).includes("두 가지 이상"), true);
});

Deno.test("scan separates printed source labels from the question in the same request", async () => {
  const scan = {
    ...outputs.scan,
    book_theme: "1~6",
    book_step: "2",
    problem_number: "06",
  };
  const { body, sessions } = await invoke("scan", "admin", scan);
  equal(sessions.length, 1);
  const format = sessions[0].agent.text.format;
  for (const key of ["book_theme", "book_step", "problem_number"]) {
    equal(format.schema.required.includes(key), true);
  }
  equal(body, scan);
  equal(
    String(sessions[0].agent.instructions).includes("problem_number"),
    true,
  );
});
Deno.test("blank and invalid source labels do not affect the extraction", async () => {
  const scan = {
    ...outputs.scan,
    book_theme: "",
    book_step: "2".repeat(25),
    problem_number: " ",
  };
  const { body } = await invoke("scan", "admin", scan);
  equal(body, outputs.scan);
});

Deno.test("the same scan session handles diagrams and passes the original image as input_image", async () => {
  const scan = {
    ...outputs.scan,
    prompt: '문항\n@figure {"kind":"cards","values":["1","2"]}',
  };
  const { sessions, body } = await invoke("scan", "admin", scan);
  equal(sessions.length, 1);
  equal(body, scan);
  equal(
    sessions[0].input[0].content.filter((p) => p.type === "input_image").map(
      (p) => p.image_url,
    ),
    [image],
  );
});

Deno.test("grading passes the question and handwritten answer in order", async () => {
  const photos = [image, "data:image/jpeg;base64,/9j/AA=="];
  const { sessions, body } = await invoke(
    "grade",
    "admin",
    outputs.scan,
    "ok",
    photos,
  );
  equal(body, outputs.grade);
  equal(
    sessions[0].input[0].content.filter((p) => p.type === "input_image").map(
      (p) => p.image_url,
    ),
    photos,
  );
});

Deno.test("explicit agent and template IDs are honored without list permissions", async () => {
  const { sessions, status, calls } = await invoke("scan", "admin", outputs.scan, "configured");
  equal(calls.includes("/v1/agents"), false);
  equal(calls.includes("/v1/agents/environments/templates"), false);
  equal(status, 200);
  equal(sessions[0].agent_id, "agent_test");
  equal(sessions[0].agent.model, undefined);
  equal(sessions[0].environment, {
    type: "openai_hosted",
    network: { access: "disabled" },
    environment_template_id: "env_test",
  });
});

Deno.test("wrong project pauses before creating any sessions", async () => {
  const { status, body, sessions } = await invoke("scan", "admin", outputs.scan, "wrong-project");
  equal(status, 502);
  equal(body.pauseQueue, true);
  equal(sessions.length, 0);
});
Deno.test("missing optional template retains the saved agent and isolated hosted environment", async () => {
  const { sessions, status } = await invoke("scan", "admin", outputs.scan, "no-template");
  equal(status, 200);
  equal(sessions[0].agent_id, "agent_test");
  equal(sessions[0].environment, { type: "openai_hosted", network: { access: "disabled" } });
});

Deno.test("permission diagnostics identify scopes without logging private values", async () => {
  const { permissionHints } = await import("../supabase/functions/lean-archive/agent-scan.ts");
  equal(permissionHints("Missing scopes: api.agents.write, api.responses.write. sk-private proj_hidden student@example.com"), ["missing","scopes","api.agents.write","api.responses.write"]);
  equal(permissionHints(null), []);
});

Deno.test("model read denial directs the key owner to List models and stops the batch", async () => {
  const { status, body, sessions } = await invoke("scan", "admin", outputs.scan, "model-read");
  equal(status, 502);
  equal(body.pauseQueue, true);
  equal(body.error.includes("List models"), true);
  equal(sessions.length, 1);
});

Deno.test("transient result lookup failure offers resume without creating another session", async () => {
  const { body, sessions } = await invoke("scan", "admin", outputs.scan, "ok", [image], true,
    (path) => path.endsWith("/items") ? new Response(null, { status: 503 }) : undefined);
  equal(body.at(-1).canResume, true);
  equal(body.at(-1).pauseQueue, true);
  equal(sessions.length, 1);
});

Deno.test("truncated provider payload only allows a read retry for a known session", async () => {
  for (const at of ["/turns", "/items", "/v1/agents/sessions"]) {
    const { body, calls } = await invoke("scan", "admin", outputs.scan, "ok", [image], true,
      (path) => path.endsWith(at) ? new Response('{"data":[') : undefined);
    equal(body.at(-1).canResume === true, at !== "/v1/agents/sessions");
    equal(body.at(-1).pauseQueue, true);
    equal(calls.filter(path => path === "/v1/agents/sessions").length, 1);
  }
});

Deno.test("access and rate limits preserve proof for manual lookup only after dispatch", async () => {
  for (const status of [401, 403, 429]) {
    for (const at of ["/items", "/v1/agents/sessions"]) {
      const { body } = await invoke("scan", "admin", outputs.scan, "ok", [image], true,
        (path) => path.endsWith(at) ? Response.json({ error: { code: "rate_limit_exceeded" } }, { status }) : undefined);
      equal(body.at(-1).canResume === true, false);
      equal(body.at(-1).keepTicket === true, at === "/items");
      equal(body.at(-1).pauseQueue, true);
    }
  }
});

Deno.test("creation failure never offers resume", async () => {
  const { body } = await invoke("scan", "admin", outputs.scan, "ok", [image], true,
    (path) => path === "/v1/agents/sessions" ? new Response(null, { status: 503 }) : undefined);
  equal(body.at(-1).canResume === true, false);
});

Deno.test("lookup connection failure can resume but a creation connection failure cannot", async () => {
  for (const pathToFail of ["/items", "/v1/agents/sessions"]) {
    const { body } = await invoke("scan", "admin", outputs.scan, "ok", [image], true, (path) => {
      if (path.endsWith(pathToFail)) throw new TypeError("simulated connection failure");
      return undefined;
    });
    equal(body.at(-1).canResume === true, pathToFail === "/items");
  }
});

Deno.test("resumed waiting turn checks session failure and budget immediately", async () => {
  const original = await invoke("scan", "admin", outputs.scan, "ok", [image], true);
  for (const status of ["failed", "budget_reached", "requires_action"]) {
    const { body, sessions, calls } = await invoke("scan", "admin", outputs.scan, "ok", [],
      { ticket: original.body[1].ticket }, (path) => {
        if (path.endsWith("/turns")) return Response.json({ data: [{ id: "turn_test", status: "waiting" }] });
        if (path.endsWith("/sess_test")) return Response.json({ id: "sess_test", status });
        return undefined;
      });
    equal(sessions.length, 0);
    equal(calls.includes("/v1/agents/sessions/sess_test"), true);
    equal(body.at(-1).canResume === true, false);
    equal(body.at(-1).keepTicket === true, false);
    equal(body.at(-1).pauseQueue, true);
    equal(typeof body.at(-1).error, "string");
  }
});

Deno.test("rate limits and exhausted quota have distinct messages", async () => {
  const messages = [];
  for (const code of ["rate_limit_exceeded", "insufficient_quota"]) {
    const { body } = await invoke("scan", "admin", outputs.scan, "ok", [image], true,
      (path) => path.endsWith("/items") ? Response.json({ error: { code } }, { status: 429 }) : undefined);
    messages.push(body.at(-1).error);
    equal(body.at(-1).canResume === true, false);
  }
  equal(messages[0] !== messages[1], true);
});

Deno.test("scan instructions preserve observed pool labels and plot geometry", async () => {
  const { sessions } = await invoke("scan");
  const instructions = sessions[0].agent.instructions;
  for (const phrase of ['"kind":"pool"', '"labels"', '"aspect"', '0.25~4', "선행 0", "빨간 원", "반복 라벨", "출발대"]) {
    equal(instructions.includes(phrase), true);
  }
  const example = instructions.match(/\{"kind":"pool",[^}]+\}/)?.[0];
  const pool = JSON.parse(example ?? "{}");
  equal(pool.labels.every((value: string) => /^\d{1,3}$/.test(value)), true);
});

Deno.test("source number with leading zero and extracted lane order survive the full scan path", async () => {
  const prompt = '서로 다른 레인을 고르시오.\n@figure {"kind":"pool","labels":["4","3","2","1"]}';
  const scan = { ...outputs.scan, prompt, problem_number:"08", topic:"조합" };
  const { body, sessions } = await invoke("scan", "admin", scan, "ok", [image], true);
  equal(body.at(-1).result, scan);
  equal(sessions.length, 1);
});
