import assert from 'node:assert/strict';
import test from 'node:test';
import { createDailyEntryState } from '../src/dailyEntryState.js';

const workspace = { day: '2026-08-13', state: { days: { '2026-08-13': { completed: true } } } };
const nextDay = { day: '2026-08-14', state: { days: { '2026-08-14': { completed: false } } } };
const unavailable = { day: nextDay.day, state: null, error: 'Workspace unavailable' };

for (const order of ['save before rollover', 'rollover queued before save']) {
  for (const rollover of [nextDay, unavailable]) {
    test(`DailyEntry keeps the workspace mounted: ${order}, ${rollover.error ? 'storage error' : 'daily gate'}`, async () => {
      const entry = createDailyEntryState();
      const rendered = [];
      entry.subscribe(() => rendered.push(entry.getSnapshot()));
      entry.setSession(workspace);
      entry.didCommitSession(workspace);

      let resolveRollover;
      const reading = new Promise(resolve => { resolveRollover = resolve; })
        .then(() => entry.setSession(rollover));
      if (order === 'rollover queued before save') {
        resolveRollover();
        await reading;
        // The next session was published, but the open bank is still the last committed view.
        assert.equal(entry.getSnapshot().session, rollover);
      }

      let finishSave;
      const writing = new Promise(resolve => { finishSave = resolve; });
      const save = entry.run('Saving', () => writing, assert.fail);
      await entry.run('Duplicate', assert.fail, assert.fail);
      resolveRollover();
      await reading;

      assert.equal(entry.isPending(), true);
      const activeViews = rendered.filter(view => view.pending);
      assert.ok(activeViews.length > 0);
      for (const view of activeViews) assert.equal(view.session, workspace);
      assert.equal(entry.getSnapshot().session, workspace);

      finishSave();
      await save;
      assert.equal(entry.isPending(), false);
      assert.deepEqual(entry.getSnapshot(), { pending: null, session: rollover });
    });
  }
}
