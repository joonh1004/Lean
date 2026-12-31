import { test } from "node:test";
import assert from "node:assert/strict";
import * as records from "../src/records.js";
import { encodeSnapshot, decodeSnapshot } from "../src/syncProtocol.js";

const event = {type:"event",title:"모의고사",time:"13:30",date:"2026-12-31",color:"blue"};
const days = ["2027-01-08","2026-12-31","2027-01-08","2027-02-01"];

test("multiple events are independent, sorted, and saved once per selected day", async () => {
  const batch = records.createDatedRecords(event, days);
  assert.deepEqual(batch.map(r=>r.date),["2026-12-31","2027-01-08","2027-02-01"]);
  assert.equal(new Set(batch.map(r=>r.id)).size,3);
  assert.ok(batch.every(r=>r.time==="13:30" && r.color==="blue" && r.title==="모의고사"));
  const store = {version:1,records:batch,folders:[]};
  const snapshot = await encodeSnapshot({records:JSON.stringify(store),quotes:null,problems:[]});
  assert.deepEqual(JSON.parse(decodeSnapshot(snapshot).records),store);
  const edited = records.updateRecord(store,batch[1].id,{title:"변경"});
  assert.deepEqual(edited.records.map(r=>r.title),["모의고사","변경","모의고사"]);
  assert.equal(records.deleteRecord(edited,batch[0].id).records.length,2);
});

test("task deadlines vary independently while the creation day stays intact", () => {
  const task={type:"task",title:"복습",date:"2027-01-01",dueDate:null,color:"green"};
  const tasks=records.createDatedRecords(task,["2027-01-08","2027-01-15"]);
  assert.deepEqual(tasks.map(r=>r.dueDate),["2027-01-08","2027-01-15"]);
  assert.ok(tasks.every(r=>!r.done && r.color==="green" && r.date==="2027-01-01" && records.calendarDate(r)===null));
  const next=records.updateRecord({records:tasks},tasks[0].id,{done:true,completedDate:"2027-01-07"});
  assert.equal(next.records[1].done,false);
  assert.equal(records.createDatedRecords(task)[0].dueDate,null);
});

test("one invalid date blocks the whole batch, including an empty selection", () => {
  assert.throws(()=>records.createDatedRecords(event,[]));
  assert.throws(()=>records.createDatedRecords(event,["2027-01-05","2027-02-29"]));
  assert.throws(()=>records.createDatedRecords({type:"task",title:"복습",date:event.date},[null]));
  assert.equal(records.createDatedRecords(event,["2028-02-29"])[0].date,"2028-02-29");
});
