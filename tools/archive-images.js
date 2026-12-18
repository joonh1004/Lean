import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { join, posix, relative } from "node:path";

const maxPng = 10 * 1024 * 1024;
const maxBody = Math.ceil(maxPng / 3) * 4 + 4096;
const prefix = "data:image/png;base64,";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const signature = Buffer.from("89504e470d0a1a0a", "hex");

function fail(status) {
  throw Object.assign(new Error("Archive image rejected"), { status });
}

function folder(value, limit) {
  if (
    typeof value !== "string" ||
    !value ||
    value.trim() !== value ||
    value.length > limit ||
    Buffer.byteLength(value) > 255 ||
    /[<>:"/\\|?*\x00-\x1f]|[.]$/.test(value) ||
    /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(
      value,
    )
  )
    fail(400);
  return value;
}

function pngBytes(value) {
  if (typeof value !== "string" || !value.startsWith(prefix)) fail(400);
  const raw = value.slice(prefix.length);
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length > maxPng) fail(413);
  if (
    bytes.toString("base64") !== raw ||
    !bytes.subarray(0, 8).equals(signature) ||
    bytes.length < 57 ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("latin1", 12, 16) !== "IHDR" ||
    !bytes.readUInt32BE(16) ||
    !bytes.readUInt32BE(20)
  )
    fail(400);
  let hasData = false;
  for (let p = 8; p + 12 <= bytes.length; ) {
    const size = bytes.readUInt32BE(p);
    const type = bytes.toString("latin1", p + 4, p + 8);
    p += size + 12;
    if (type === "IDAT" && size) hasData = true;
    if (type === "IEND" && !size && hasData && p === bytes.length) return bytes;
  }
  fail(400);
}

async function save(root, payload) {
  const { owner, id, subject, topic, png } = payload ?? {};
  if (![owner, id].every((x) => typeof x === "string" && uuid.test(x)))
    fail(400);
  const parts = ["images", folder(subject, 60), folder(topic, 100)];
  const bytes = pngBytes(png);
  let directory = await realpath(root);
  // Never recursively create through an unchecked parent or Windows junction.
  for (const part of parts) {
    directory = join(directory, part);
    try {
      await mkdir(directory);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const stat = await lstat(directory);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      relative(directory, await realpath(directory))
    )
      fail(403);
  }
  const path = join(directory, (owner + "_" + id).toLowerCase() + ".png");
  let handle;
  try {
    handle = await open(path, "wx", 0o600);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) fail(403);
    if (stat.size !== bytes.length) fail(409);
    const existing = await open(path, "r");
    try {
      if (!(await existing.readFile()).equals(bytes)) fail(409);
    } finally {
      await existing.close();
    }
    return;
  }
  try {
    await handle.writeFile(bytes);
  } finally {
    await handle.close();
  }
}

export default function archiveImages() {
  function install(server) {
    server.middlewares.use(async (req, res, next) => {
      const reply = (status) => {
        res.writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify({ saved: status === 200 }));
      };
      let path;
      try {
        path = posix.normalize(
          decodeURIComponent(req.url.split("?")[0]).replaceAll("\\", "/"),
        );
      } catch {
        return reply(400);
      }
      if (/(?:^|\/)images[. ]*(?:\/|$)/i.test(path)) return reply(403);
      if (req.url !== "/__lean/archive-image") return next();
      if (req.method !== "POST") return reply(405);
      const host = req.headers.host || "";
      if (
        host !== "127.0.0.1:" + req.socket.localPort ||
        req.headers.origin !== "http://" + host ||
        !["127.0.0.1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress)
      )
        return reply(403);
      if (
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
          req.headers["content-type"] || "",
        )
      )
        return reply(415);
      if (Number(req.headers["content-length"]) > maxBody) return reply(413);
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > maxBody) return reply(413);
          chunks.push(chunk);
        }
        await save(
          server.config.root,
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        );
        reply(200);
      } catch (error) {
        if (!res.destroyed)
          reply(error instanceof SyntaxError ? 400 : error.status || 500);
      }
    });
  }
  return {
    name: "lean-archive-images",
    configureServer: install,
    configurePreviewServer: install,
  };
}
