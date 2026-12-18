import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("question stars: optional 1–5 ratings and owner-admin column-only updates", async () => {
  const db = new PGlite();
  const migrate = async (name) =>
    db.exec(
      await readFile(
        new URL("../supabase/migrations/" + name, import.meta.url),
        "utf8",
      ),
    );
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
    await migrate("004_lean_archive.sql");
    await migrate("006_saved_scan_hashes.sql");
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const [owner, other, user] = ids;
    await db.query("insert into auth.users values ($1), ($2), ($3)", ids);
    await db.query(
      "insert into lean_sync_workspace values ($1,'admin'),($2,'admin'),($3,'user')",
      ids,
    );
    const seed = async (id) =>
      (
        await db.query(
          `
      insert into lean_questions(owner_id,subject,topic,prompt,purpose,answer)
      values ($1,'Math','Numbers','1+1','','2') returning *
    `,
          [id],
        )
      ).rows[0];
    const old = await seed(owner);
    const foreign = await seed(other);
    const restricted = await seed(user);
    await migrate("007_question_stars.sql");
    const login = (id) =>
      db.query("select set_config('test.uid',$1,false)", [id]);
    const rate = async (id, stars) =>
      (
        await db.query(
          "update lean_questions set stars=$2 where id=$1 returning *",
          [id, stars],
        )
      ).rows;
    const add = async (stars) =>
      (
        await db.query(
          `
      insert into lean_questions(subject,topic,prompt,purpose,answer,stars)
      values ('Math','Numbers','1+1','','2',$1) returning owner_id,stars
    `,
          [stars],
        )
      ).rows;
    await db.exec("set role anon");
    await assert.rejects(rate(old.id, 1), { code: "42501" });
    await db.exec("set role authenticated");
    await login(user);
    assert.deepEqual(await rate(restricted.id, 3), []);
    await assert.rejects(add(2), { code: "42501" });
    await login(owner);
    assert.deepEqual((await db.query("select * from lean_questions")).rows, [
      { ...old, stars: null },
    ]);
    assert.deepEqual(await rate(foreign.id, 3), []);
    assert.deepEqual(await add(4), [{ owner_id: owner, stars: 4 }]);
    await seed(owner);
    for (const stars of [1, 2, 3, 4, 5, null]) {
      assert.deepEqual(await rate(old.id, stars), [{ ...old, stars }]);
    }
    for (const stars of [0, 6]) {
      await assert.rejects(rate(old.id, stars), { code: "23514" });
      await assert.rejects(add(stars), { code: "23514" });
    }
    const columns = await db.query(`
      select column_name from information_schema.columns
      where table_schema='public' and table_name='lean_questions'
      and has_column_privilege('public.lean_questions',column_name,'UPDATE')
    `);
    assert.deepEqual(columns.rows, [{ column_name: "stars" }]);
    await assert.rejects(
      db.exec("update lean_questions set stars=2,answer='3'"),
      { code: "42501" },
    );
    await assert.rejects(db.exec("delete from lean_questions"), {
      code: "42501",
    });
    await login(other);
    assert.deepEqual((await db.query("select * from lean_questions")).rows, [
      { ...foreign, stars: null },
    ]);
  } finally {
    await db.close();
  }
});
