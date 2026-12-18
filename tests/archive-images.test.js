import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import archiveImages from "../tools/archive-images.js";

const owner = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const prefix = "data:image/png;base64,";
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const payload = {
  owner,
  id,
  subject: "수학",
  topic: "다항식",
  png: prefix + pixel,
};

async function fixture(t, preview = false) {
  const root = await mkdtemp(join(tmpdir(), "lean-archive-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let handle;
  const plugin = archiveImages();
  const install = preview
    ? plugin.configurePreviewServer
    : plugin.configureServer;
  install({
    config: { root },
    middlewares: {
      use(fn) {
        handle = fn;
      },
    },
  });
  async function request(data = {}, opts = {}) {
    const req = Readable.from([
      Buffer.from(opts.raw ?? JSON.stringify({ ...payload, ...data })),
    ]);
    req.socket = { remoteAddress: opts.remote ?? "127.0.0.1", localPort: 5173 };
    req.method = opts.method ?? "POST";
    req.url = opts.url ?? "/__lean/archive-image";
    req.headers = {
      host: "127.0.0.1:5173",
      origin: "http://127.0.0.1:5173",
      "content-type": "application/json",
      ...opts.headers,
    };
    let code;
    await handle(
      req,
      {
        writeHead(status) {
          code = status;
        },
        end(body) {
          assert.deepEqual(JSON.parse(body), { saved: code === 200 });
        },
      },
      () => {
        code = "next";
      },
    );
    return code;
  }
  return { root, request };
}

test("archive dev: original PNG, idempotent repeats and independent owners", async (t) => {
  const { root, request } = await fixture(t);
  const dir = join(root, "images", "수학", "다항식");
  assert.equal(await request(), 200);
  assert.equal(await request(), 200);
  const different =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  assert.equal(await request({ png: prefix + different }), 409);
  assert.equal(await request({ owner: id }), 200);
  assert.equal((await readdir(dir)).length, 2);
  assert.deepEqual(
    await readFile(join(dir, owner + "_" + id + ".png")),
    Buffer.from(pixel, "base64"),
  );
});

test("archive preview: local-only API and private image paths", async (t) => {
  const { request } = await fixture(t, true);
  for (const headers of [
    { host: "localhost:5173" },
    { origin: undefined },
    { origin: "http://127.0.0.1:5174" },
    { host: "127.0.0.1:5174", origin: "http://127.0.0.1:5174" },
  ])
    assert.equal(await request({}, { headers }), 403);
  assert.equal(await request({}, { remote: "192.0.2.1" }), 403);
  assert.equal(await request({}, { method: "GET" }), 405);
  assert.equal(
    await request({}, { headers: { "content-type": "text/plain" } }),
    415,
  );
  for (const url of [
    "/images/test.png",
    "/%69mages/test.png?raw",
    "/@fs/C:/Lean/IMAGES/test.png",
    "/images%5ctest.png",
  ])
    assert.equal(await request({}, { method: "GET", url }), 403);
  assert.equal(await request({}, { url: "/src/main.jsx" }), "next");
  assert.equal(await request({}, { remote: "::ffff:127.0.0.1" }), 200);
});

test("reject unsafe names, invalid data and oversized uploads before creating directories", async (t) => {
  const { root, request } = await fixture(t);
  for (const topic of [
    "..",
    "A/../B",
    "C:\\x",
    "NUL.txt",
    "CoM1",
    "LPT²",
    "a.",
    "a:b",
    "a\0b",
    "",
  ])
    assert.equal(await request({ topic }), 400);
  for (const data of [
    { subject: ".." },
    { owner: "x" },
    { id: "../test" },
    { png: "data:image/jpeg;base64," + pixel },
    { png: prefix + "YXNk" },
    { png: prefix + pixel + "!" },
  ])
    assert.equal(await request(data), 400);
  assert.equal(await request({}, { raw: "{" }), 400);
  assert.equal(
    await request({}, { headers: { "content-length": "15000000" } }),
    413,
  );
  assert.equal(
    await request({
      png: prefix + Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64"),
    }),
    413,
  );
  assert.deepEqual(await readdir(root), []);
});

test("reject directory symlinks and Windows junctions", async (t) => {
  const { root, request } = await fixture(t);
  const outside = join(root, "outside");
  await mkdir(outside);
  await mkdir(join(root, "images"));
  await symlink(outside, join(root, "images", "수학"), "junction");
  assert.equal(await request(), 403);
  assert.deepEqual(await readdir(outside), []);
});
