// Executes application state transitions and htm templates in Node, without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import htm from 'htm';
import Companions from '../src/companions.js';
import * as flow from '../src/character-flow.js';

function harness() {
  const storage = new Map();
  const effects = [];
  const base = {
    h: (type, props, ...children) => ({ type, props: { ...props, children } }), htm,
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
    useRef: value => ({ current: value }), useEffect: () => {}, useLayoutEffect: () => {},
    setTimeout: fn => { effects.push(fn); return effects.length; }, clearTimeout: () => {},
    setInterval: () => 1, clearInterval: () => {},
    Companions, ...flow,
  };
  const ui = vm.createContext({ ...base });
  const uiSource = readFileSync(new URL('../src/character-ui.js', import.meta.url), 'utf8').replace(/^import .*;\r?$/gm, '').replace(/export /g, '');
  vm.runInContext(uiSource + '\nglobalThis.components = { AnimatedCharacter, CharacterPair, WelcomeCharacter, ShelfCharacter, TaskCompanion, ResultCharacters, resetCharacterMemory, useShelfVisitor, ShelfVisitor, COMPANION_NAMES };', ui);
  const context = vm.createContext({ ...base, ...ui.components, qrcode: () => {},
    window: { addEventListener() {} }, location: { hash: '', search: '', pathname: '/' },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
  });
  let source = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8').replace(/^import .*;\r?$/gm, '');
  source = source.slice(0, source.lastIndexOf('render(html`<${App} />`'));
  vm.runInContext(source + '\nglobalThis.api = { get S() { return S; }, studentLogin, finishPick, startClass, joinStudent, sendTask, answerChoice, closeAnswer, reveal, endClass, goChapter, resetAll, Buddy, bonus, Invite, ChoiceDialog, TextDialog, VoiceDialog, SubmitDialog, PaperAnswer, ResultDialog, StudentApp, LearningProfile, Guide, App, get steps() { return STEPS; } };', context);
  return { api: context.api, components: ui.components, storage };
}

function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return expand(node.type(node.props));
  return { ...node, props: { ...node.props, children: expand(node.props.children) } };
}
function text(node) { return JSON.stringify(expand(node)); }
function buttons(node, label) {
  const out = [];
  function walk(n) { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object') return; if (n.type === 'button' && JSON.stringify(n.props.children).includes(label)) out.push(n); walk(n.props.children); }
  walk(expand(node)); return out;
}

test('onboarding, bookshelf, active book, joined class, wait and reveal follow FigJam', () => {
  const { api: a, storage } = harness();
  assert.equal(a.S.chapter, 10);
  assert.ok(text(a.App()).includes('角色互動'));
  a.studentLogin(); assert.equal(a.S.s.screen, 'pick');
  assert.ok(text(a.StudentApp()).includes('選一個喜歡的形狀'));
  a.S.s.draft = { shape: 'pink', eye: 'happy' }; a.finishPick();
  assert.equal(a.S.s.screen, 'welcome'); assert.equal(storage.size, 1);
  const welcome = a.StudentApp();
  assert.ok(text(welcome).includes('很高興認識你'));
  buttons(welcome, '進入書櫃')[0].props.onClick();
  assert.equal(a.S.s.screen, 'shelf'); assert.ok(a.S.flags.characterShelf);
  a.startClass({ cid: '501', subj: '自然', mode: 'free' });
  assert.equal(a.S.s.screen, 'shelf'); assert.equal(a.S.s.invite, false);
  assert.ok(text(a.StudentApp()).includes('character-live-book'));
  a.joinStudent(); assert.equal(a.S.s.inClass, true);
  a.sendTask('choice', { q: '找北方', opts: ['北極星', '天狼星'], n: 2, limit: 90 });
  assert.equal(a.S.timer.taskId, a.S.task.id);
  assert.ok(text(a.ChoiceDialog()).includes('送出'));
  a.answerChoice('A');
  assert.ok(text(a.ChoiceDialog()).includes('已送出答案'));
  buttons(a.ChoiceDialog(), '修改答案')[0].props.onClick();
  assert.equal(a.S.s.choiceEditing, true);
  assert.ok(!text(a.ChoiceDialog()).includes('已送出答案'));
  buttons(a.ChoiceDialog(), '取消修改')[0].props.onClick();
  assert.equal(a.S.s.choiceEditing, false);
  a.closeAnswer(); assert.equal(a.S.s.modal, 'choice');
  a.reveal('A'); assert.ok(text(a.ResultDialog()).includes(flow.CHARACTER_LINES.right));
  a.S.task.answers[12] = 'B'; assert.ok(text(a.ResultDialog()).includes(flow.CHARACTER_LINES.wrong));
  delete a.S.task.answers[12];
  assert.ok(text(a.ResultDialog()).includes('這題你沒有作答'));
  assert.ok(!text(a.ResultDialog()).includes(flow.CHARACTER_LINES.wrong));
  a.endClass(); assert.equal(a.S.timer, null); assert.equal(a.S.s.modal, null);
  assert.ok(text(a.StudentApp()).includes('今天的學習完成了'));
});

test('new task and replay clear old state; saved avatar survives login', () => {
  const { api: a } = harness();
  a.S.s.draft = { shape: 'cyan', eye: 'calm' }; a.finishPick();
  a.startClass({ cid: '501', subj: '自然', mode: 'free' }); a.joinStudent();
  a.sendTask('choice', { limit: 90 }); a.answerChoice('B'); a.S.s.choiceEditing = true;
  a.sendTask('choice');
  assert.equal(a.S.s.choiceEditing, false); assert.equal(a.S.timer, null);
  assert.equal(flow.hasSubmitted(a.S.task, 12), false);
  a.goChapter(10);
  assert.equal(a.S.task, null); assert.equal(a.S.cls.live, false);
  assert.equal(a.S.s.avatar.shape, 'cyan');
  a.studentLogin(); assert.equal(a.S.s.screen, 'shelf');
  assert.ok(text(a.LearningProfile()).includes('學習紀錄'));
  buttons(a.LearningProfile(), '編輯我的角色')[0].props.onClick();
  a.S.s.draft.eye = 'happy'; a.finishPick();
  assert.equal(a.S.s.screen, 'shelf', 'editing an existing avatar skips first meeting');
  assert.equal(a.S.s.avatar.eye, 'happy');
});

test('guide has executable steps for the full character demonstration', () => {
  const { api: a } = harness();
  const steps = a.steps[10];
  steps[0].run(); a.S.s.draft = { shape: 'green', eye: 'big' }; a.finishPick();
  assert.ok(steps[0].done());
  for (let i = 1; i < steps.length; i++) { steps[i].run(); assert.ok(steps[i].done(), 'step ' + i); }
  assert.equal(a.S.cls.live, false);
  assert.equal(a.S.s.screen, 'end');
});

test('bookshelf keeps A-KI visible and redirects wrong-book choices to the live lesson', () => {
  const { api: a, components } = harness();
  a.S.s.draft = { shape: 'pink', eye: 'happy' }; a.finishPick();
  a.S.s.screen = 'shelf';
  a.startClass({ cid: '501', subj: '自然', mode: 'free' });
  assert.ok(text(a.StudentApp()).includes(flow.CHARACTER_LINES.class));
  function findBook(node, title) {
    if (Array.isArray(node)) return node.map(n => findBook(n, title)).find(Boolean);
    if (!node || typeof node !== 'object') return;
    if (node.props?.['aria-label'] === `閱讀「${title}」`) return node;
    return findBook(node.props?.children, title);
  }
  findBook(expand(a.StudentApp()), '國文 2下').props.onClick();
  assert.equal(a.S.s.screen, 'shelf');
  assert.equal(a.S.s.inClass, false);
  assert.ok(text(a.StudentApp()).includes('現在是自然課喔！我們一起去《自然科學 5下》吧！'));
  findBook(expand(a.StudentApp()), '自然科學 5下').props.onClick();
  assert.equal(a.S.s.inClass, true);
  assert.equal(a.S.s.wrongBook, false);
  assert.ok(!text(components.ShelfCharacter({ avatar: a.S.s.avatar, live: false })).includes(flow.CHARACTER_LINES.class));
});

test('shelf easter egg is controlled from the demo guide only, never from the student UI', () => {
  const { api: a } = harness();
  a.S.s.draft = { shape: 'pink', eye: 'happy' }; a.finishPick();
  a.S.s.screen = 'shelf';
  const shelf = text(a.StudentApp());
  for (const label of ['書櫃彩蛋', '封面後面', '面板上緣', '出來玩']) assert.ok(!shelf.includes(label), label);
  assert.equal(a.S.shelfEgg.mode, 'cover'); assert.equal(a.S.shelfEgg.play, 0);
  buttons(a.Guide(), '面板上緣')[0].props.onClick();
  assert.equal(a.S.shelfEgg.mode, 'edge');
  const go = buttons(a.Guide(), '出來玩')[0];
  assert.equal(go.props.disabled, false);
  go.props.onClick();
  assert.equal(a.S.shelfEgg.play, 1);
  // 書櫃回報正在播：按鈕寫出誰在播、不能再按
  a.S.shelfEgg.playing = 'nonnon'; a.S.shelfEgg.played = true;
  assert.equal(buttons(a.Guide(), '諾諾播放中')[0].props.disabled, true);
  a.S.shelfEgg.playing = null;
  const again = buttons(a.Guide(), '再玩一次')[0];
  assert.equal(again.props.disabled, false);
  again.props.onClick();
  assert.equal(a.S.shelfEgg.play, 2);
  a.S.s.screen = 'pick';
  assert.equal(buttons(a.Guide(), '不在書櫃')[0].props.disabled, true);
  a.S.s.screen = 'shelf';
  a.startClass({ cid: '501', subj: '自然', mode: 'free' });
  assert.equal(buttons(a.Guide(), '上課中')[0].props.disabled, true);
});


test('answer dialogs contain their linked timer and restore the background timer when minimized', () => {
  const { api: a } = harness();
  a.startClass({ cid: '501', subj: '', mode: 'free' }); a.joinStudent();
  for (const [type, dialog] of [['choice', 'ChoiceDialog'], ['text', 'TextDialog'], ['voice', 'VoiceDialog'], ['shot', 'SubmitDialog']]) {
    a.sendTask(type, { limit: 90 });
    a.S.s.modal = type === 'shot' ? 'submit' : type;
    assert.ok(text(a[dialog]()).includes('student-task-timer'), type);
    assert.ok(!text(a.StudentApp()).includes('timer-card'), type);
    a.S.timer.paused = true; a.S.timer.left = 9;
    assert.ok(text(a[dialog]()).includes('00:09'));
    assert.ok(!text(a[dialog]()).includes('student-task-timer hurry'));
    a.S.timer.paused = false; a.S.timer.endAt = Date.now() + 9000;
    assert.ok(text(a[dialog]()).includes('student-task-timer hurry'));
    a.S.s.modal = null;
    assert.ok(text(a.StudentApp()).includes('timer-card'));
    a.S.timer.taskId = 'different-task';
    assert.ok(!text(a[dialog]()).includes('student-task-timer'));
    a.S.timer = null;
    assert.ok(!text(a[dialog]()).includes('student-task-timer'));
  }
});


test('class invitation features only Pebble and joins the teacher page from either book', () => {
  for (const readingBook of [null, 'another book']) {
    const { api: a } = harness();
    a.S.s.screen = 'reader'; a.S.s.readingBook = readingBook;
    a.startClass({ cid: '501', subj: 'science', mode: 'free' });
    assert.equal(a.S.s.invite, true);
    const invitation = expand(a.Invite());
    const actors = [];
    const walk = node => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      if (node.props['data-character']) actors.push(node.props['data-character']);
      walk(node.props.children);
    };
    walk(invitation);
    assert.deepEqual(actors, ['pebble']);
    const content = JSON.stringify(invitation);
    assert.equal(content.includes('science'), true);
    const action = buttons(a.Invite(), '')[0];
    assert.ok(action);
    action.props.onClick();
    assert.equal(a.S.s.invite, false);
    assert.equal(a.S.s.inClass, true);
    assert.equal(a.S.s.follow, true);
    assert.equal(a.S.s.page, a.S.t.page);
    assert.notEqual(a.S.s.readingBook, 'another book');
  }
});


test('companion roles retain A-KI results and use Pebble for book guidance and points', () => {
  const { api: a, components: c } = harness();
  const props = { avatar: { shape: 'pink', eye: 'happy' }, live: true, classId: 1 };
  assert.ok(text(c.ShelfCharacter(props)).includes('"data-character":"aki"'));
  const guidance = text(c.ShelfCharacter({ ...props, message: 'Go to class' }));
  assert.ok(guidance.includes('"data-character":"pebble"'));
  assert.ok(!guidance.includes('"data-character":"aki"'));
  const result = c.ResultCharacters({ avatar: props.avatar, kind: 'wrong' });
  assert.equal(result.props.action, 'fist');
  assert.ok(text(result).includes('"data-character":"aki"'));
  const reflection = c.CharacterPair({ avatar: props.avatar, action: 'askC' });
  const actors = reflection.props.children.filter(n => n?.props?.who);
  assert.equal(actors.find(n => n.props.who === 'aki').props.then, 'wait');
  a.S.s.avatar = props.avatar;
  a.startClass({ cid: '501', subj: '', mode: 'free' }); a.joinStudent();
  a.bonus(12, 1);
  assert.equal(a.S.s.rx.kind, 'scoring');
  const buddy = a.Buddy();
  const actor = buddy.props.children.find(n => n?.props?.who);
  assert.equal(actor.props.who, 'pebble'); assert.equal(actor.props.action, 'nod');
});
