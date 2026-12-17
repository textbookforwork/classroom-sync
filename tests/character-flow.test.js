import test from 'node:test';
import assert from 'node:assert/strict';
import { encouragementDue, hasSubmitted, resultKind, CHARACTER_LINES } from '../src/character-flow.js';
import Companions from '../src/companions.js';

const task = { id: 'q1', type: 'choice', limit: 90, status: 'collecting', answers: {} };
const input = { task, timer: { taskId: 'q1', endAt: 90_000 }, now: 60_000, enteredAt: 0, submitted: false, seen: false };

test('timed encouragement starts at 30 seconds, once, only while answering', () => {
  assert.equal(encouragementDue({ ...input, now: 59_999 }), false);
  assert.equal(encouragementDue(input), true);
  for (const patch of [{ submitted: true }, { seen: true }, { now: 90_000 }, { task: { ...task, status: 'closed' } }, { task: { ...task, status: 'revealed' } }, { task: { ...task, limit: 20 } }, { task: null }]) {
    assert.equal(encouragementDue({ ...input, ...patch }), false);
  }
});

test('paused, completed, detached timers cannot encourage; extension delays it', () => {
  for (const patch of [{ paused: true }, { done: true }, { taskId: 'previous' }, { endAt: 120_000 }]) {
    assert.equal(encouragementDue({ ...input, timer: { ...input.timer, ...patch } }), false);
  }
  assert.equal(encouragementDue({ ...input, timer: null }), false);
});

test('untimed question counts a minute from student entry, not teacher dispatch', () => {
  const untimed = { ...input, task: { ...task, limit: 0 }, enteredAt: 10_000 };
  assert.equal(encouragementDue({ ...untimed, now: 69_999 }), false);
  assert.equal(encouragementDue({ ...untimed, now: 70_000 }), true);
  assert.equal(encouragementDue({ ...untimed, now: 80_000, submitted: true }), false);
});

test('all four answer types suppress reminders after submission', () => {
  for (const [type, field, value] of [['choice', 'answers', 'A'], ['text', 'texts', '我的答案'], ['voice', 'voices', { sec: 4 }], ['shot', 'subs', { ink: [] }]]) {
    assert.equal(hasSubmitted({ type, [field]: { 12: value } }, 12), true);
    assert.equal(hasSubmitted({ type, [field]: {} }, 12), false);
  }
});

test('right, wrong and no response remain distinct', () => {
  assert.equal(resultKind({ ...task, correct: 'A', answers: { 12: 'A' } }, 12), 'right');
  assert.equal(resultKind({ ...task, correct: 'A', answers: { 12: 'B' } }, 12), 'wrong');
  assert.equal(resultKind({ ...task, correct: 'A' }, 12), 'none');
  assert.equal(resultKind(task, 12), null);
  assert.equal(CHARACTER_LINES.wait, '你剛剛為什麼會選這個答案呢？');
});

test('supplied animation rigs cover the selected actions and all avatar combinations', () => {
  for (const who of ['aki', 'nonnon', 'pebble', 'mimo', 'fern']) {
    assert.ok(Companions.actsOf(who).wave);
    assert.ok(Companions.actsOf(who).idle);
  }
  for (const action of ['wave', 'fist', 'ask', 'wait', 'cheer']) {
    for (const time of [0, .4, 1, 3]) {
      assert.ok(Object.values(Companions.pose('aki', action, time)).every(Number.isFinite));
    }
  }
  for (const shape of Object.keys(Companions.ME_SHAPES)) {
    for (const eye of Companions.ME_EYES) {
      const who = Companions.me(shape, eye);
      for (const action of ['idle', 'wave', 'wait', 'cheer', 'stretch']) assert.ok(Companions.actsOf(who)[action]);
    }
  }
});
