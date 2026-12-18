import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("saved scan hashes: UTF-8 text digest, no photo payload, admin RLS and read-only access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      grant usage on schema auth to anon, authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.uid', true), '')::uuid
      $$;
      create table public.lean_sync_workspace(owner_id uuid primary key, role text);
      grant select on public.lean_sync_workspace to authenticated;
    `);
    for (const name of ["004_lean_archive.sql", "006_saved_scan_hashes.sql"]) {
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
    }
    const [a, b, user] = [randomUUID(), randomUUID(), randomUUID()];
    const photo = "data:image/jpeg;base64,/9j/AA==";
    const hash = createHash("sha256").update(photo, "utf8").digest("hex");
    const seed = async (owner, value) =>
      (
        await db.query(
          `
      insert into lean_questions(owner_id,subject,topic,prompt,purpose,answer,photo)
      values ($1,'Math','Numbers','1+1','','',$2) returning id
    `,
          [owner, value],
        )
      ).rows[0].id;
    await db.query("insert into auth.users values ($1), ($2), ($3)", [
      a,
      b,
      user,
    ]);
    await db.query(
      "insert into lean_sync_workspace values ($1,'admin'),($2,'admin'),($3,'user')",
      [a, b, user],
    );
    const qa = await seed(a, photo);
    const qb = await seed(b, photo);
    await seed(user, photo);
    await seed(a, null);
    await seed(a, "");
    const login = (id) =>
      db.query("select set_config('test.uid',$1,false)", [id]);
    const read = async () =>
      (await db.query("select * from public.lean_saved_scan_hashes")).rows;
    await db.exec("set role anon");
    await assert.rejects(read(), { code: "42501" });
    await db.exec("set role authenticated");
    await login(user);
    assert.deepEqual(await read(), []);
    await login(a);
    assert.deepEqual(await read(), [{ id: qa, owner_id: a, photo_hash: hash }]);
    await login(b);
    assert.deepEqual(await read(), [{ id: qb, owner_id: b, photo_hash: hash }]);
    for (const privilege of ["INSERT", "UPDATE", "DELETE"]) {
      const result = await db.query(
        "select has_table_privilege('public.lean_saved_scan_hashes', $1) as allowed",
        [privilege],
      );
      assert.equal(result.rows[0].allowed, false);
    }
  } finally {
    await db.close();
  }
});
