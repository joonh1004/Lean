export type AgentProgress = (percent: 40 | 55 | 70 | 85 | 95) => void;

type AgentOptions = {
  task: string;
  key: string;
  input: unknown;
  instructions: string;
  schema: Record<string, unknown>;
  progress?: AgentProgress;
  onSession?: (sessionId: string) => Promise<void>;
  resumeSessionId?: string;
};
type Page<T> = { data: T[]; has_more?: boolean; last_id?: string };
type Session = { id: string; status: string; agent?: { model?: string } };
type Turn = { id: string; status: string; subagent_id?: string | null; usage?: { input_tokens?: number; output_tokens?: number } };
type Message = {
  type: string;
  role: string;
  phase?: string | null;
  status: string;
  turn_id: string;
  content: { type: string; text?: string }[];
};

export class AgentError extends Error {
  constructor(
    message: string,
    readonly pauseQueue = false,
    readonly recovery: "none" | "auto" | "manual" = "none",
  ) { super(message); }
}
const invalid = "에이전트 응답을 확인할 수 없어요.";
const base = "https://api.openai.com/v1/agents";

// Only log known permission vocabulary, never raw provider messages or user input.
const diagnosticTerms = new Set((
  "missing scope scopes permission permissions restricted unrestricted role roles owner admin member project organization org user service account application key keys api " +
  "access allowed allow denied forbidden insufficient enabled disabled authorized unauthorized supported unsupported required requires feature beta preview tier billing paid credits quota spend spending limit limits budget control controls hard monthly " +
  "verified verify verification model models inference responses response read write create use list run agent agents sessions session environment environments template hosted openai_hosted sandbox sandboxes network tools files file image images input output policy policies region country ip allowlist endpoint resource method invalid token authentication credentials " +
  "not only must cannot currently available unavailable please contact support dashboard settings data retention zero storage store tracing logs log streaming stream safety group groups blocked organization_access"
).split(" "));
export function permissionHints(message: unknown) {
  if (typeof message !== "string") return [];
  return (message.toLowerCase().match(/[a-z0-9_-]+(?:[.][a-z0-9_-]+)*/g) ?? [])
    .filter(word => diagnosticTerms.has(word) || /^api[.][a-z_.]{1,64}[.](read|write|create|connect)$/.test(word))
    .slice(0, 80);
}

function userInput(input: unknown) {
  if (!Array.isArray(input)) {
    throw new AgentError("에이전트 입력을 확인해 주세요.");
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
    throw new AgentError("에이전트 입력의 형식이나 크기를 확인해 주세요.");
  });
  return [{ role: "user", type: "message", content }];
}

function checkSession(session: Session) {
  if (session.status === "budget_reached") {
    throw new AgentError("에이전트 세션 지출 한도에 도달했어요.", true);
  }
  if (session.status === "requires_action") {
    throw new AgentError("에이전트가 도구 승인을 기다리고 있어요.", true);
  }
  if (session.status === "failed") {
    throw new AgentError("에이전트 환경 실행에 실패했어요.", true);
  }
}

export async function runArchiveAgent(
  { task, key, input, instructions, schema, progress, onSession, resumeSessionId }: AgentOptions,
): Promise<Record<string, unknown>> {
  const timeout = AbortSignal.timeout(105000);
  const headers = {
    Authorization: "Bearer " + key,
    "OpenAI-Beta": "agents=v1",
    "Content-Type": "application/json",
  };

  let stage = "구성 조회";
  let activeSession = Boolean(resumeSessionId);
  function temporaryLookupError() {
    return new AgentError("에이전트 조회가 일시적으로 중단됐어요.", true, "auto");
  }
  async function request<T>(path: string, body?: unknown): Promise<T> {
    const lookup = !body && activeSession && path.startsWith("/sessions/");
    const manual = lookup ? "manual" : "none";
    let response: Response;
    try {
      response = await fetch(base + path, {
        headers,
        signal: timeout,
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      });
      if (response.ok) return await response.json();
    } catch (error) {
      console.warn("lean_agent_error", JSON.stringify({
        task, stage, reason: timeout.aborted ? "timeout" : error instanceof SyntaxError ? "invalid_response" : "connection",
      }));
      if (lookup) throw temporaryLookupError();
      if (timeout.aborted) throw error;
      throw new AgentError(body
        ? "세션 생성 결과를 받지 못했어요. 다시 변환하면 비용이 발생할 수 있어요."
        : "에이전트 연결을 확인해 주세요.", true);
    }
    const error = await response.json().catch(() => null);
    const code = error?.error?.code;
    const hints = response.status === 403 ? permissionHints(error?.error?.message) : [];
    const modelDenied = hints.join(" ").includes("model read access") || hints.includes("api.model.read");
    console.warn("lean_agent_error", JSON.stringify({
      task, stage, status: response.status,
      reason: modelDenied ? "model_read" : response.status >= 500 ? "provider_unavailable" :
        response.status === 429 ? (code === "rate_limit_exceeded" ? "rate_limit" : "quota") :
        response.status === 401 || response.status === 403 ? "permission" : "http_error",
    }));
    if (lookup && (response.status >= 500 || response.status === 408)) throw temporaryLookupError();
    if (modelDenied) {
      throw new AgentError("모델 접근이 거절됐어요. 키의 List models 권한과 프로젝트의 모델 설정을 확인해 주세요.", true, manual);
    }
    if (response.status === 429) {
      if (code === "rate_limit_exceeded") {
        throw new AgentError("에이전트 요청 속도 한도에 도달했어요.", true, manual);
      }
      throw new AgentError(
        "에이전트 키의 사용량과 지출 한도를 확인해 주세요.", true, manual,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new AgentError(stage + " 실패 · 에이전트 키와 프로젝트 권한을 확인해 주세요.", true, manual);
    }
    throw new AgentError("에이전트 " + stage + " 실패 (" + response.status + ").", true);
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
      if (!page.last_id) throw new AgentError(invalid);
      cursor = "&after=" + encodeURIComponent(page.last_id);
    }
    if (!matches.length && path === "/environments/templates") return undefined;
    if (!matches.length) throw new AgentError("Lean Agent가 있는 프로젝트의 API 키를 등록해 주세요.", true);
    if (matches.length !== 1) {
      throw new AgentError(name + " 이름이 중복돼요. ID를 지정해 주세요.", true);
    }
    return matches[0].id;
  }

  async function createSession() {
    const [agentId, templateId] = await Promise.all([
      lookup("", "Lean Agent", "LEAN_AGENT_ID"),
      lookup(
        "/environments/templates",
        "Lean Environment",
        "LEAN_AGENT_ENV_TEMPLATE_ID",
      ),
    ]);
    progress?.(40);
    // Never replay creation after a timeout: each POST can start a billed turn.
    stage = "세션 생성";
    return await request<Session>("/sessions", {
      agent_id: agentId,
      agent: {
        instructions,
        text: { format: { type: "json_schema", schema }, verbosity: "low" },
      },
      environment: {
        type: "openai_hosted",
        network: { access: "disabled" },
        ...(templateId ? { environment_template_id: templateId } : {}),
      },
      spend_control: { limit: 500 },
      input: userInput(input),
      stream: false,
    });
  }

  try {
    const session: Session = resumeSessionId ? { id: resumeSessionId, status: "" } : await createSession();
    checkSession(session);
    if (!session.id) throw new AgentError(invalid);
    if (!resumeSessionId) await onSession?.(session.id);
    activeSession = true;
    if (session.status === "running") progress?.(70);
    stage = "실행 확인";
    const path = "/sessions/" + encodeURIComponent(session.id);
    for (let poll = 0; !timeout.aborted; poll++) {
      if (poll > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
      if (poll % 4 === 3) checkSession(await request<Session>(path));
      const turns = await request<Page<Turn>>(
        path + "/turns?order=desc&limit=20",
      );
      const turn = turns.data.find((t) => t.subagent_id == null);
      if (turn?.status === "in_progress") progress?.(70);
      if (!turn || turn.status === "queued" || turn.status === "in_progress") {
        continue;
      }
      if (turn.status === "waiting") {
        checkSession(await request<Session>(path));
        continue;
      }
      if (turn.status !== "completed" || !turn.id) {
        throw new AgentError("에이전트가 요청을 완료하지 못했어요.", true);
      }
      progress?.(85);
      stage = "결과 조회";
      const items = await request<Page<Message>>(
        path + "/items?order=desc&limit=100",
      );
      const messages = items.data.filter((m) =>
        m.type === "message" && m.role === "assistant" &&
        m.status === "completed" &&
        m.turn_id === turn.id
      );
      const result = messages.find((m) => m.phase === "final_answer") ??
        messages.find((m) => m.phase == null);
      if (!result) continue;
      const output = result.content.filter((c) => c.type === "output_text").map(
        (c) => c.text,
      ).join("");
      const parsed = JSON.parse(output);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new AgentError(invalid);
      }
      if (!resumeSessionId) {
        console.log("lean_meter", JSON.stringify({
          task, api: "agents", model: session.agent?.model, status: turn.status,
          input: turn.usage?.input_tokens, output: turn.usage?.output_tokens,
        }));
      }
      return parsed;
    }
    throw temporaryLookupError();
  } catch (error) {
    if (error instanceof AgentError) throw error;
    if (timeout.aborted) {
      if (activeSession) throw temporaryLookupError();
      throw new AgentError("에이전트 " + stage + " 시간이 초과됐어요.", true);
    }
    if (error instanceof TypeError) throw new AgentError("에이전트 연결을 확인해 주세요.", true);
    throw new AgentError(invalid);
  }
}
