import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("question sources preserve legacy data, enforce character limits and keep stars-only updates", async () => {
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
    await migrate("007_question_stars.sql");
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const [owner, other, user] = ids;
    await db.query("insert into auth.users values ($1), ($2), ($3)", ids);
    await db.query(
      "insert into lean_sync_workspace values ($1,'admin'),($2,'admin'),($3,'user')",
      ids,
    );
    const login = (id) =>
      db.query("select set_config('test.uid',$1,false)", [id]);
    await login(owner);
    const legacy =
      "insert into lean_questions(subject,topic,prompt,purpose,answer,stars) values ('Math','Numbers','1+1','','2',4) returning *";
    const old = (await db.query(legacy)).rows[0];
    await migrate("008_question_source.sql");
    await db.exec("set role authenticated");
    const read = async () =>
      (await db.query("select * from lean_questions")).rows;
    const empty = {
      textbook: null,
      book_theme: null,
      book_step: null,
      problem_number: null,
    };
    assert.deepEqual(await read(), [{ ...old, ...empty }]);
    const saved = (await db.query(legacy)).rows[0];
    assert.deepEqual(saved, { ...saved, ...empty });
    const insert = async (values) =>
      (
        await db.query(
          `
      insert into lean_questions(subject,topic,prompt,purpose,answer,textbook,book_theme,book_step,problem_number)
      values ('Math','Numbers','1+1','','2',$1,$2,$3,$4)
      returning textbook,book_theme,book_step,problem_number
    `,
          values,
        )
      ).rows[0];
    const limits = [100, 40, 24, 24].map((n) => "가".repeat(n));
    assert.deepEqual(Object.values(await insert(limits)), limits);
    for (const [i, column] of Object.keys(empty).entries()) {
      const invalid = [...limits];
      invalid[i] += "가";
      await assert.rejects(insert(invalid), { code: "23514" });
      await assert.rejects(
        db.query("update lean_questions set " + column + "=null"),
        { code: "42501" },
      );
    }
    assert.deepEqual(
      (
        await db.query(
          "update lean_questions set stars=5 where id=$1 returning stars",
          [old.id],
        )
      ).rows,
      [{ stars: 5 }],
    );
    await login(other);
    assert.deepEqual(await read(), []);
    await login(user);
    assert.deepEqual(await read(), []);
    await assert.rejects(insert(limits), { code: "42501" });
  } finally {
    await db.close();
  }
});
