import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const [a, b, user, first, second] = [1, 2, 3, 4, 5].map(
  (n) => "00000000-0000-4000-8000-00000000000" + n,
);

test("scan feedback: owner/admin isolation, PostgREST upsert, correction and withdrawal", async () => {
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
    await db.query("insert into auth.users values ($1), ($2), ($3)", [
      a,
      b,
      user,
    ]);
    await db.query(
      "insert into lean_sync_workspace values ($1,'admin'),($2,'admin'),($3,'user')",
      [a, b, user],
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/005_scan_feedback.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const login = (id) =>
      db.query("select set_config('test.uid',$1,false)", [id]);
    const counts = async () =>
      (
        await db.query(
          "select owner_id, kind, hits::int from lean_scan_counts order by kind",
        )
      ).rows;
    const read = async () =>
      (await db.query("select * from lean_scan_feedback")).rows;
    const save = (owner, id, types) =>
      db.query(
        `
      insert into lean_scan_feedback(owner_id, extraction_id, types) values ($1,$2,$3)
      on conflict(owner_id, extraction_id) do update set owner_id=excluded.owner_id,
        extraction_id=excluded.extraction_id, types=excluded.types returning *
    `,
        [owner, id, types],
      );
    const remove = () => db.query("delete from lean_scan_feedback returning *");
    await db.exec("set role anon");
    await assert.rejects(read(), { code: "42501" });
    await assert.rejects(counts(), { code: "42501" });
    await assert.rejects(save(a, first, []), { code: "42501" });
    await db.exec("set role authenticated");
    await login(a);
    await db.query(
      "insert into lean_scan_feedback(extraction_id,types) values ($1,'{}')",
      [first],
    );
    assert.equal((await read())[0].owner_id, a);
    assert.deepEqual(await counts(), []);
    for (const bad of [
      "{order,order}",
      "{other}",
      "{NULL}",
      "{{order,layout}}",
    ]) {
      await assert.rejects(save(a, first, bad), { code: "23514" });
    }
    await save(a, first, [
      "order",
      "layout",
      "omission",
      "recognition",
      "addition",
    ]);
    assert.equal((await counts()).length, 5);
    await save(a, first, ["order"]);
    await save(a, second, ["order"]);
    assert.deepEqual(await counts(), [{ owner_id: a, kind: "order", hits: 2 }]);
    await save(a, first, []);
    assert.deepEqual(await counts(), [{ owner_id: a, kind: "order", hits: 1 }]);
    await assert.rejects(
      db.query("update lean_scan_feedback set extraction_id=gen_random_uuid()"),
      { code: "42501" },
    );
    await assert.rejects(
      db.query("update lean_scan_feedback set created_at=now()"),
      { code: "42501" },
    );
    await login(user);
    await assert.rejects(save(user, first, ["layout"]), { code: "42501" });
    assert.deepEqual(await read(), []);
    assert.deepEqual(await counts(), []);
    await login(b);
    assert.deepEqual(await read(), []);
    assert.deepEqual(await counts(), []);
    await assert.rejects(save(a, first, ["addition"]), { code: "42501" });
    assert.equal(
      (await db.query("update lean_scan_feedback set types='{}' returning *"))
        .rows.length,
      0,
    );
    assert.equal((await remove()).rows.length, 0);
    await save(b, first, ["layout"]);
    assert.deepEqual(await counts(), [
      { owner_id: b, kind: "layout", hits: 1 },
    ]);
    assert.equal((await remove()).rows.length, 1);
    assert.deepEqual(await counts(), []);
    await login(a);
    assert.equal((await read()).length, 2);
    assert.deepEqual(await counts(), [{ owner_id: a, kind: "order", hits: 1 }]);
  } finally {
    await db.close();
  }
});
