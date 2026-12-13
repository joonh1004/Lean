import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
test("existing owner and new members are isolated",async()=>{
const db=new PGlite();
const a="11111111-1111-4111-8111-111111111111", b="22222222-2222-4222-8222-222222222222", c="33333333-3333-4333-8333-333333333333";
const payload=JSON.stringify({version:1,records:null,quotes:null,problems:[]});
try {
await db.exec(`create role anon; create role authenticated; create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users(id uuid primary key,email text unique);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
await db.exec(await readFile('supabase/migrations/001_lean_sync.sql','utf8'));
await db.query("insert into auth.users values ($1,'owner@example.org')",[a]);
await db.query("insert into public.lean_sync_workspace(owner_id, revision, payload) values($1,1,$2)",[a,payload]);
await db.exec(await readFile('supabase/migrations/002_lean_members.sql','utf8'));
await db.query("insert into auth.users values ($1,'study_1@lean-users.invalid')",[b]);
await assert.rejects(db.query("insert into auth.users values ($1,'Study_1@lean-users.invalid')",[c]));
await assert.rejects(db.query("insert into auth.users values ($1,'joonh1004@lean-users.invalid')",[c]));
await assert.rejects(db.query("insert into auth.users values ($1,'x@lean-users.invalid')",[c]));
const get=async()=> (await db.query("select username,original_owner,revision,payload from public.lean_sync_workspace")).rows;
await db.exec("set role anon");await assert.rejects(get());
await db.exec("set role authenticated");
await db.query("select set_config('test.uid',$1,false)",[b]);
assert.deepEqual(await get(),[{username:"study_1",original_owner:false,revision:0,payload:null}]);
await assert.rejects(db.query("select lean_sync_write($1,1,$2)",[a,payload]));
await assert.rejects(db.exec("update lean_sync_workspace set original_owner=true"));
await db.query("select lean_sync_write($1,0,$2)",[b,payload]);
await db.query("select set_config('test.uid',$1,false)",[a]);
assert.deepEqual(await get(),[{username:"joonh1004",original_owner:true,revision:1,payload}]);
}finally{await db.close()}
});
