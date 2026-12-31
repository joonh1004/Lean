import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { chromium, devices, webkit } from "playwright";
import { createServer } from "vite";
import { createRecord, RECORDS_KEY } from "../src/records.js";
import { encodeSnapshot } from "../src/syncProtocol.js";

const fixtureOrigin = "https://fixture-project.supabase.co";
const config = { url: fixtureOrigin, key: "sb_publishable_fixture_only" };
const owner = "11111111-1111-4111-8111-111111111111";
const username = "fixture_owner";
const email = username + "@lean-users.invalid";
const password = "fixture-only-password";
const pointerKey = "lean.sync.workspace.v1";
const basePrefix = "lean.sync.base.v1." + fixtureOrigin + "." + owner + ".";
const revision = 7;
const staleTitle = "이 브라우저에만 남은 테스트 과제";
const cloudTitle = "클라우드에서 받은 테스트 과제";

function records(id, title) {
  const now = "2026-08-13T12:00:00.000Z";
  const record = createRecord(
    { type: "task", title, date: "2026-08-13" },
    id,
    now,
  );
  return JSON.stringify({ version: 1, records: [record], folders: [] });
}

const staleRecords = records("fixture-local", staleTitle);
const cloudRecords = records("fixture-cloud", cloudTitle);
const payload = await encodeSnapshot({
  records: cloudRecords,
  quotes: null,
  problems: [],
});

async function checkLogin(browserType, options, origin) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({
      ...options,
      serviceWorkers: "block",
    });
    const writes = [];
    let serverRev = revision,
      serverPayload = payload;
    const reads = [];
    const authCalls = [];
    const unexpected = [];
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      if (url.origin === origin) return route.continue();
      if (url.origin !== fixtureOrigin) return route.abort();

      const headers = { "access-control-allow-origin": origin };
      const response = (json, status = 200) =>
        route.fulfill({ status, json, headers });
      if (method === "OPTIONS")
        return route.fulfill({
          status: 204,
          headers: {
            ...headers,
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers":
              request.headers()["access-control-request-headers"] || "*",
          },
        });

      if (method === "POST" && url.pathname === "/auth/v1/token") {
        const credentials = request.postDataJSON();
        authCalls.push(credentials.email);
        if (credentials.email !== email || credentials.password !== password)
          return response({ message: "Invalid fixture credentials" }, 400);
        return response({
          access_token: "fixture-access",
          refresh_token: "fixture-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: owner, email, aud: "authenticated" },
        });
      }
      if (
        method === "GET" &&
        url.pathname === "/rest/v1/lean_sync_workspace" &&
        url.searchParams.get("owner_id") === "eq." + owner
      ) {
        const select = url.searchParams.get("select");
        reads.push(select);
        const row = {
          owner_id: owner,
          username,
          original_owner: true,
          role: "member",
          revision: serverRev,
          payload: serverPayload,
        };
        const result = Object.fromEntries(
          select.split(",").map((key) => [key, row[key]]),
        );
        return response(
          request.headers().accept?.includes("vnd.pgrst.object")
            ? result
            : [result],
        );
      }
      if (
        url.pathname === "/rest/v1/rpc/lean_sync_write" &&
        method === "POST"
      ) {
        const body = request.postDataJSON();
        writes.push(body);
        if (
          body.expected_revision !== serverRev ||
          body.expected_owner !== owner
        )
          return response(null);
        serverPayload = body.next_payload;
        return response(++serverRev);
      }
      if (url.pathname.startsWith("/rest/") && method !== "GET") {
        writes.push(method + " " + url.pathname);
        return response(
          { message: "Cloud writes are forbidden in this fixture" },
          403,
        );
      }
      unexpected.push(method + " " + url.pathname);
      return response({ message: "Unhandled fixture request" }, 404);
    });

    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Seed once so that the reload triggered by applying the cloud does not
    // overwrite the session or mask changes to the legacy profile.
    await page.addInitScript(
      ({ key, value }) => {
        if (sessionStorage.getItem("lean.fixture.seeded")) return;
        sessionStorage.setItem("lean.fixture.seeded", "1");
        localStorage.setItem(key, value);
      },
      { key: RECORDS_KEY, value: staleRecords },
    );

    await page.goto(origin);
    await page.getByLabel("아이디", { exact: true }).fill(username);
    await page.getByLabel("비밀번호", { exact: true }).fill(password);
    await page.getByRole("button", { name: "로그인", exact: true }).click();

    const cloudTask = page.getByRole("checkbox", {
      name: cloudTitle,
      exact: true,
    });
    const failure = page
      .getByRole("status")
      .filter({ hasText: /충돌 · 비교 필요|동기화 재시도|연결 오류/ });
    await expect(cloudTask.or(failure).first()).toBeVisible({ timeout: 20000 });
    assert.deepEqual(
      writes,
      [],
      "Login must never upload the unrecognized browser copy",
    );
    assert.deepEqual(
      authCalls,
      [email],
      "Applying the cloud must reopen the authenticated session",
    );
    assert.ok(
      reads.includes("owner_id,username,original_owner,role,revision"),
      "Expected a verified account profile",
    );
    assert.ok(
      reads.includes("revision,payload"),
      "Expected a cloud snapshot read",
    );
    assert.deepEqual(unexpected, []);
    assert.deepEqual(errors, []);
    if (await failure.isVisible())
      assert.fail("First login stopped at " + (await failure.innerText()));
    await expect(cloudTask).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: staleTitle, exact: true }),
    ).toHaveCount(0);

    const workspace = await page.evaluate(
      ({ pointerKey, recordsKey, basePrefix }) => {
        const pointer = JSON.parse(localStorage.getItem(pointerKey));
        return {
          pointer,
          activeRecords: localStorage.getItem(
            "lean.profile." + pointer?.id + "." + recordsKey,
          ),
          legacyRecords: localStorage.getItem(recordsKey),
          base: JSON.parse(localStorage.getItem(basePrefix + pointer?.id)),
        };
      },
      { pointerKey, recordsKey: RECORDS_KEY, basePrefix },
    );
    assert.ok(workspace.pointer?.id && workspace.pointer.id !== "legacy");
    assert.ok(
      workspace.pointer.backups.some(({ id }) => id === "legacy"),
      "The old workspace must be restorable",
    );
    assert.equal(workspace.activeRecords, cloudRecords);
    assert.equal(workspace.legacyRecords, staleRecords);
    assert.deepEqual(workspace.base, {
      revision,
      payload: createHash("sha256").update(payload).digest("hex"),
    });
    assert.deepEqual(writes, []);

    // The device and server each add a different task after the same base.
    const addTask = (id, title) =>
      JSON.stringify({
        ...JSON.parse(cloudRecords),
        records: [
          ...JSON.parse(cloudRecords).records,
          ...JSON.parse(records(id, title)).records,
        ],
      });
    const device = addTask("ipad", "패드 과제");
    const remote = addTask("desktop", "PC 과제");
    serverPayload = await encodeSnapshot({
      records: remote,
      quotes: null,
      problems: [],
    });
    serverRev++;
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      ["lean.profile." + workspace.pointer.id + "." + RECORDS_KEY, device],
    );
    await page.reload();
    for (const name of ["패드 과제", "PC 과제", cloudTitle]) {
      await expect(
        page.getByRole("checkbox", { name, exact: true }),
      ).toBeVisible({ timeout: 15000 });
    }
    assert.equal(writes.length, 1);
    assert.equal(writes[0].expected_revision, revision + 1);
    const titles = JSON.parse(JSON.parse(serverPayload).records).records.map(
      (x) => x.title,
    );
    assert.deepEqual(
      titles.sort(),
      [cloudTitle, "패드 과제", "PC 과제"].sort(),
    );
    // Inspect the isolated backup and then return to the cloud without writing it.
    await page.getByRole("button", { name: "계정 설정" }).click();
    await page.getByRole("button", { name: "계정 관리 및 동기화" }).click();
    page.on("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: /기존 브라우저 데이터/ }).click();
    await expect(
      page.getByRole("checkbox", { name: staleTitle, exact: true }),
    ).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "로컬 백업", exact: true }).click();
    await page.getByRole("button", { name: "저장된 복사본 비교" }).click();
    await page
      .getByRole("button", { name: "이 브라우저 백업 후 클라우드 복사본 열기" })
      .click();
    await expect(
      page.getByRole("checkbox", { name: "패드 과제", exact: true }),
    ).toBeVisible({ timeout: 15000 });
    assert.equal(writes.length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const cacheDir = await mkdtemp(join(tmpdir(), "lean-login-sync-"));
let server;
try {
  const moduleId = "virtual:lean-sync-config";
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    envFile: false,
    cacheDir,
    define: { __LEAN_LOCAL_DASHBOARD__: "false" },
    plugins: [
      {
        name: "lean-fixture-sync-config",
        resolveId: (id) => (id === moduleId ? "\0" + id : undefined),
        load: (id) =>
          id === "\0" + moduleId
            ? "export default " + JSON.stringify(config)
            : undefined,
      },
    ],
    server: { host: "127.0.0.1", port: 0, hmr: false },
  });
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const targets = [
    ["Chromium desktop", chromium, { viewport: { width: 1440, height: 900 } }],
    ["WebKit iPad portrait", webkit, devices["iPad (gen 7)"]],
  ];
  const results = await Promise.allSettled(
    targets.map(([, type, options]) => checkLogin(type, options, origin)),
  );
  for (const [index, result] of results.entries()) {
    const name = targets[index][0];
    if (result.status === "fulfilled") console.log(name + ": passed");
    else {
      console.error(name + ": failed", result.reason);
      process.exitCode = 1;
    }
  }
} finally {
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
