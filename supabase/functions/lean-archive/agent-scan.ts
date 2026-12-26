type ScanOptions = {
  key: string;
  input: unknown;
  instructions: string;
  schema: Record<string, unknown>;
};
type Page<T> = { data: T[]; has_more?: boolean; last_id?: string };
type Session = { id: string; status: string };
type Turn = { id: string; status: string; subagent_id?: string | null };
type Message = {
  type: string;
  role: string;
  phase: string;
  status: string;
  turn_id: string;
  content: { type: string; text?: string }[];
};

class ReviewError extends Error {}
const invalid = "에이전트 응답을 확인할 수 없어요.";
const base = "https://api.openai.com/v1/agents";

function userInput(input: unknown) {
  if (!Array.isArray(input)) {
    throw new ReviewError("검토 입력을 확인해 주세요.");
  }
  const parts = input.flatMap((entry) =>
    entry?.role === "user" ? entry.content : entry
  );
  const content = parts.map((part) => {
    if (part?.type === "input_text" && typeof part.text === "string") {
      return { type: "input_text", text: part.text };
    }
    if (
      part?.type === "input_image" && typeof part.image_url === "string" &&
      part.image_url.startsWith("data:image/") &&
      part.image_url.length <= 1048576
    ) {
      return { type: "input_image", image_url: part.image_url };
    }
    throw new ReviewError("검토 입력의 형식이나 크기를 확인해 주세요.");
  });
  return [{ role: "user", type: "message", content }];
}

function checkSession(session: Session) {
  if (session.status === "budget_reached") {
    throw new ReviewError("에이전트 세션 지출 한도에 도달했어요.");
  }
  if (session.status === "requires_action") {
    throw new ReviewError("에이전트가 도구 승인을 기다리고 있어요.");
  }
  if (session.status === "failed") {
    throw new ReviewError("에이전트 환경 실행에 실패했어요.");
  }
}

export async function reviewVisualScan(
  { key, input, instructions, schema }: ScanOptions,
): Promise<Record<string, unknown>> {
  const timeout = AbortSignal.timeout(62000);
  const headers = {
    Authorization: "Bearer " + key,
    "OpenAI-Beta": "agents=v1",
    "Content-Type": "application/json",
  };

  async function request<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(base + path, {
      headers,
      signal: timeout,
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 429) {
      throw new ReviewError(
        "에이전트 키의 사용량과 지출 한도를 확인해 주세요.",
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new ReviewError("에이전트 키와 프로젝트 권한을 확인해 주세요.");
    }
    if (!response.ok) {
      throw new ReviewError("에이전트 요청 실패 (" + response.status + ").");
    }
    return await response.json();
  }

  async function lookup(path: string, name: string, override: string) {
    const configured = Deno.env.get(override)?.trim();
    if (configured) return configured;
    const matches = [];
    let cursor = "";
    for (;;) {
      const page = await request<Page<{ id: string; name: string }>>(
        path + "?limit=100" + cursor,
      );
      matches.push(...page.data.filter((row) => row.name === name && row.id));
      if (!page.has_more) break;
      if (!page.last_id) throw new ReviewError(invalid);
      cursor = "&after=" + encodeURIComponent(page.last_id);
    }
    if (matches.length !== 1) {
      throw new ReviewError(name + " 이름과 프로젝트를 확인해 주세요.");
    }
    return matches[0].id;
  }

  try {
    const [agentId, templateId] = await Promise.all([
      lookup("", "Lean Agent", "LEAN_AGENT_ID"),
      lookup(
        "/environments/templates",
        "Lean Environment",
        "LEAN_AGENT_ENV_TEMPLATE_ID",
      ),
    ]);
    // Never replay creation after a timeout: each POST can start a billed turn.
    const session = await request<Session>("/sessions", {
      agent_id: agentId,
      agent: {
        instructions,
        text: { format: { type: "json_schema", schema }, verbosity: "low" },
      },
      environment: {
        type: "openai_hosted",
        environment_template_id: templateId,
      },
      spend_control: { limit: 500 },
      input: userInput(input),
      stream: false,
    });
    checkSession(session);
    if (!session.id) throw new ReviewError(invalid);
    const path = "/sessions/" + encodeURIComponent(session.id);
    for (let poll = 0; !timeout.aborted; poll++) {
      if (poll > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
      if (poll % 4 === 3) checkSession(await request<Session>(path));
      const turns = await request<Page<Turn>>(
        path + "/turns?order=desc&limit=20",
      );
      const turn = turns.data.find((t) => t.subagent_id == null);
      if (!turn || turn.status === "queued" || turn.status === "in_progress") {
        continue;
      }
      if (turn.status !== "completed" || !turn.id) {
        throw new ReviewError("에이전트가 문항 검토를 마치지 못했어요.");
      }
      const items = await request<Page<Message>>(
        path + "/items?order=desc&limit=100",
      );
      const result = items.data.find((m) =>
        m.type === "message" && m.role === "assistant" &&
        m.phase === "final_answer" && m.status === "completed" &&
        m.turn_id === turn.id
      );
      if (!result) continue;
      const output = result.content.filter((c) => c.type === "output_text").map(
        (c) => c.text,
      ).join("");
      const parsed = JSON.parse(output);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new ReviewError(invalid);
      }
      return parsed;
    }
    throw new ReviewError("에이전트 응답 대기 시간이 지났어요.");
  } catch (error) {
    if (timeout.aborted) {
      throw new ReviewError("에이전트 응답 대기 시간이 지났어요.");
    }
    if (error instanceof ReviewError) throw error;
    throw new ReviewError(invalid);
  }
}
