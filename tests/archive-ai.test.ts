import { handle } from "../supabase/functions/lean-archive/handler.ts";

const models = {
  scan: "gpt-6.2-sol",
  grade: "gpt-6.2-sol",
  exam: "gpt-6-luna",
};
type Task = keyof typeof models;
const outputs = {
  scan: { prompt: "1+1", topic: "덧셈", answer: "2", stars: 1 },
  grade: { result: "wrong", feedback: "다시 계산하세요." },
  exam: { order: [1] },
};

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw Error(JSON.stringify({ actual, expected }));
  }
}

async function invoke(
  task: Task,
  access = "admin",
  scanResult: typeof outputs.scan & { has_visual?: boolean } = outputs.scan,
  agent?: "ok" | "failure",
) {
  const originalFetch = globalThis.fetch;
  const originalGet = Deno.env.get;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_ANON_KEY: "test-anon",
    OPENAI_API_KEY: "test-key",
    LEAN_MODEL: "legacy-override",
  };
  if (agent) env.OPENAI_AGENT_API_KEY = "agent-test-key";
  const calls: string[] = [];
  const agentRequests: Record<string, unknown>[] = [];
  const requests: Record<string, unknown>[] = [];
  try {
    Deno.env.get = ((name: string) => env[name]) as typeof originalGet;
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      calls.push(url.pathname);
      if (req.url === "https://db.invalid/auth/v1/user") {
        return Response.json({ id: "tester" }, {
          status: access === "invalid" ? 401 : 200,
        });
      }
      if (
        url.origin === env.SUPABASE_URL &&
        url.pathname === "/rest/v1/lean_sync_workspace" &&
        url.searchParams.get("owner_id") === "eq.tester"
      ) {
        return Response.json([{ role: access }]);
      }
      if (
        url.origin === "https://api.openai.com" &&
        url.pathname.startsWith("/v1/agents")
      ) {
        if (!agent) throw Error("Unexpected agent request");
        equal(req.headers.get("authorization"), "Bearer agent-test-key");
        equal(req.headers.get("openai-beta"), "agents=v1");
        switch (url.pathname) {
          case "/v1/agents":
            return Response.json({
              data: [{ id: "agent_test", name: "Lean Agent" }],
            });
          case "/v1/agents/environments/templates":
            return Response.json({
              data: [{ id: "env_test", name: "Lean Environment" }],
            });
          case "/v1/agents/sessions":
            agentRequests.push(await req.json());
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
                  text: JSON.stringify({
                    ...outputs.scan,
                    prompt: '문항\n@figure {"kind":"cards","values":["1","2"]}',
                  }),
                }],
              }],
            });
        }
      }
      if (req.url !== "https://api.openai.com/v1/responses") {
        throw Error("Unexpected request");
      }
      equal(req.headers.get("authorization"), "Bearer test-key");
      requests.push(await req.json());
      return Response.json({
        status: "completed",
        usage: {
          input_tokens: 120,
          output_tokens: 35,
          input_tokens_details: { cached_tokens: 10 },
          output_tokens_details: { reasoning_tokens: 15 },
        },
        output: [{
          type: "message",
          content: [{
            text: JSON.stringify(task === "scan" ? scanResult : outputs[task]),
          }],
        }],
      });
    };
    const res = await handle(
      new Request("https://function.invalid", {
        method: "POST",
        headers: access === "missing" ? {} : { Authorization: "Bearer test" },
        body: JSON.stringify({
          task,
          model: "client-override",
          data: { model: "nested-override", prompt: "1+1", count: 1 },
          images: task === "scan" ? ["data:image/jpeg;base64,/9j/"] : [],
        }),
      }),
    );
    return {
      status: res.status,
      body: await res.json(),
      calls,
      requests,
      agentRequests,
    };
  } finally {
    globalThis.fetch = originalFetch;
    Deno.env.get = originalGet;
  }
}

for (const task of Object.keys(models) as Task[]) {
  Deno.test(
    task + " uses its fixed model despite client and legacy overrides",
    async () => {
      const { status, body, requests } = await invoke(task);
      equal(status, 200);
      equal(requests.map((req) => req.model), [models[task]]);
      equal(requests[0].store, false);
      equal(body, outputs[task]);
    },
  );
}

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
  const { calls, requests } = await invoke("scan");
  equal(calls.includes("/rest/v1/lean_scan_counts"), false);
  equal(requests.length, 1);
  equal(String(requests[0].instructions).includes("낯선 양식"), true);
});

Deno.test("one Sol request transcribes, computes and checks the answer separately", async () => {
  const scan = {
    prompt: "$1+2$의 값은?\n① 2\n② 3",
    topic: "덧셈",
    answer: "② 3",
    stars: 1,
  };
  const { body, requests } = await invoke("scan", "admin", scan);
  equal(requests.length, 1);
  equal(body, { ...scan, prompt: "$1+2$의 값은?", answer: "3" });
  const instructions = String(requests[0].instructions);
  for (const pattern of ["직접 풀고", "최종 답선지", "빈 문자열", "손글씨"]) {
    equal(instructions.includes(pattern), true);
  }
  equal(instructions.includes("인쇄된 정답만"), false);
});
Deno.test("scan keeps statements, tables and conditions before the answer list", async () => {
  const prompt = "옳은 것을 모두 구하시오.\n@box ㄱ. 조건 1 ㄴ. 조건 2\n| x | y |\n|---|---|\n| 1 | 2 |";
  const { body } = await invoke("scan", "admin", {
    ...outputs.scan,
    prompt: prompt + "\n① ㄱ ② ㄴ ③ ㄱ, ㄴ",
    answer: "③ ㄱ, ㄴ",
  });
  equal(body.prompt, prompt);
  equal(body.answer, "ㄱ, ㄴ");
});

Deno.test("numbered conditions before the question are preserved", async () => {
  const prompt = "두 조건을 만족하는 값을 구하시오.\n① 양수이다.\n② 짝수이다.\n가장 작은 값은?";
  const { body } = await invoke("scan", "admin", {
    ...outputs.scan,
    prompt: prompt + " ① 1 ② 2 ③ 3 ④ 4 ⑤ 5",
  });
  equal(body.prompt, prompt);
  const withoutOptions = await invoke("scan", "admin", { ...outputs.scan, prompt });
  equal(withoutOptions.body.prompt, prompt);
});

Deno.test("incomplete scans and oversized answers preserve the question without a guessed answer", async () => {
  for (const prompt of ["", "$x$ + [확인]", "[그림 확인] 길이는?", "1+1"]) {
    const { body, requests } = await invoke("scan", "admin", {
      prompt,
      topic: "단원",
      answer: prompt === "1+1" ? "9".repeat(1501) : "3",
      stars: 9,
    });
    equal(body, { prompt, topic: "단원", answer: "", stars: null });
    equal(requests.length, 1);
  }
});

Deno.test("scan returns the fixed rating in the same call", async () => {
  const candidate = { ...outputs.scan, stars: 5 };
  const { body, requests } = await invoke("scan", "admin", candidate);
  equal(body, candidate);
  equal(requests.length, 1);
  equal(String(requests[0].instructions).includes("두 가지 이상"), true);
  const { requests: exam } = await invoke("exam");
  equal(exam[0].model, "gpt-6-luna");
  equal(String(exam[0].instructions).includes("오답양식"), true);
});

Deno.test("scan separates printed source labels from the question in the same request", async () => {
  const scan = {
    ...outputs.scan,
    book_theme: "1~6",
    book_step: "2",
    problem_number: "06",
  };
  const { body, requests } = await invoke("scan", "admin", scan);
  equal(requests.length, 1);
  const format =
    (requests[0].text as { format: { schema: { required: string[] } } }).format;
  for (const key of ["book_theme", "book_step", "problem_number"]) {
    equal(format.schema.required.includes(key), true);
  }
  equal(body, scan);
  equal(String(requests[0].instructions).includes("problem_number"), true);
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

Deno.test("text and math only stay on Responses even when the agent key is configured", async () => {
  const result = await invoke("scan", "admin", {
    ...outputs.scan,
    has_visual: false,
  }, "ok");
  equal(result.body, outputs.scan);
  equal(result.requests.length, 1);
  equal(result.calls.some((p) => p.startsWith("/v1/agents")), false);
});
Deno.test("visual scan sends one bounded agent session with the image and reads its final output", async () => {
  const result = await invoke("scan", "admin", {
    ...outputs.scan,
    has_visual: true,
  }, "ok");
  equal(result.status, 200);
  equal(result.body.visual_review, "completed");
  equal(result.body.prompt.includes("@figure"), true);
  equal(result.agentRequests.length, 1);
  const session = result.agentRequests[0];
  equal(session.agent_id, "agent_test");
  equal(session.spend_control, { limit: 500 });
  equal(session.environment, {
    type: "openai_hosted",
    environment_template_id: "env_test",
  });
  equal(
    JSON.stringify(session.input).includes("data:image/jpeg;base64,/9j/"),
    true,
  );
});
Deno.test("agent failure preserves the Responses draft and never launches another session", async () => {
  const result = await invoke("scan", "admin", {
    ...outputs.scan,
    has_visual: true,
  }, "failure");
  equal(result.status, 200);
  equal(result.body, { ...outputs.scan, visual_review: "fallback" });
  equal(result.agentRequests.length, 1);
});
