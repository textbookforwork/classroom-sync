// Run the actual TaskCompanion effect with a controlled clock; no browser or DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import htm from 'htm';
import * as flow from '../src/character-flow.js';

function mountTask() {
  let now = 0, cursor = 0, dirty = false, props, output;
  const slots = [], pending = [], intervals = new Map();
  let nextId = 0;
  const context = vm.createContext({
    ...flow, htm, h: (type, props, ...children) => ({ type, props, children }),
    Date: { now: () => now },
    useState(initial) {
      const index = cursor++;
      slots[index] ??= { value: initial };
      return [slots[index].value, value => {
        const next = typeof value === 'function' ? value(slots[index].value) : value;
        if (next !== slots[index].value) { slots[index].value = next; dirty = true; }
      }];
    },
    useEffect(callback, deps) {
      const index = cursor++, previous = slots[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        pending.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: callback() };
        });
      }
    },
    setInterval(callback) { const id = ++nextId; intervals.set(id, callback); return id; },
    clearInterval(id) { intervals.delete(id); },
  });
  const source = readFileSync(new URL('../src/character-ui.js', import.meta.url), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/export /g, '');
  vm.runInContext(source + '\nglobalThis.component = TaskCompanion;', context);
  function render(next = props) {
    props = next;
    do {
      dirty = false; cursor = 0;
      output = context.component(props);
      while (pending.length) pending.shift()();
    } while (dirty);
    return JSON.stringify(output);
  }
  return {
    render,
    tick(time) { now = time; for (const callback of [...intervals.values()]) callback(); return render(); },
    intervalCount: () => intervals.size,
    unmount() { for (const slot of slots) slot?.cleanup?.(); },
  };
}

const question = id => ({ id, type: 'choice', status: 'collecting', limit: 0, answers: {} });
const initial = task => ({ task, avatar: { shape: 'pink', eye: 'big' }, seat: 12, active: true, editing: false });

test('question reminders survive synchronized copies without replay and stop on reveal', () => {
  const view = mountTask();
  let props = initial(question('first'));
  assert.ok(view.render(props).includes(flow.CHARACTER_LINES.task));
  assert.ok(view.tick(5000).includes(flow.CHARACTER_LINES.task));
  assert.equal(view.tick(8000), 'null');
  props = JSON.parse(JSON.stringify(props));
  assert.equal(view.render(props), 'null');
  assert.ok(view.tick(60000).includes(flow.CHARACTER_LINES.encourage));
  assert.ok(view.tick(60000).includes('"who":"mimo"'));
  assert.ok(view.tick(60000).includes('"action":"fist"'));
  assert.ok(view.tick(65000).includes(flow.CHARACTER_LINES.encourage));
  assert.ok(view.tick(68000).includes(flow.CHARACTER_LINES.encourage));
  assert.equal(view.tick(72000), 'null');
  assert.equal(view.render(JSON.parse(JSON.stringify(props))), 'null');
  assert.equal(view.tick(120000), 'null');
  props = { ...props, task: question('next') };
  assert.ok(view.render(props).includes(flow.CHARACTER_LINES.task));
  assert.equal(view.intervalCount(), 1);
  assert.equal(view.render({ ...props, task: { ...props.task, status: 'revealed' } }), 'null');
  assert.equal(view.intervalCount(), 0);
  view.unmount();
});

test('quick answer edits never repeat reflection; inactive views cancel their timer', () => {
  const view = mountTask();
  let props = initial(question('edit'));
  view.render(props); view.tick(1000);
  props = { ...props, task: { ...props.task, answers: { 12: 'A' } } };
  assert.ok(view.render(props).includes(flow.CHARACTER_LINES.wait));
  assert.ok(view.render(props).includes('"who":"aki"'));
  assert.ok(view.render(props).includes('"action":"askC"'));
  assert.equal(view.render({ ...props, editing: true }), 'null');
  props = { ...props, task: { ...props.task, answers: { 12: 'B' } } };
  const waiting = view.render(props);
  assert.ok(waiting.includes('wait'));
  assert.ok(!waiting.includes(flow.CHARACTER_LINES.wait));
  assert.ok(!view.tick(60000).includes(flow.CHARACTER_LINES.encourage));
  assert.equal(view.render({ ...props, active: false }), 'null');
  assert.equal(view.intervalCount(), 0);
  view.unmount();
});

test('unmount clears the running question interval', () => {
  const view = mountTask();
  view.render(initial(question('unmount')));
  assert.equal(view.intervalCount(), 1);
  view.unmount();
  assert.equal(view.intervalCount(), 0);
});
