import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import htm from 'htm';
import Companions from './companions.js';
import { CHARACTER_LINES, encouragementDue, hasSubmitted } from './character-flow.js';
import { characterPlacement } from './character-placement.js';
import './character.css';

const html = htm.bind(h);
export const COMPANION_NAMES = { aki: '阿奇', nonnon: '諾諾', pebble: '大頭', mimo: '咪寶', fern: '小芬' };
const taskMemories = new Map();
export function resetCharacterMemory() { taskMemories.clear(); }

export function AnimatedCharacter({ who = 'aki', avatar, action = 'idle', size = 120, label, then = 'idle', lookAt }) {
  const host = useRef();
  const player = useRef();
  const shape = avatar?.shape || 'pink', eye = avatar?.eye || 'big';
  useEffect(() => {
    const id = who === 'me' ? Companions.me(shape, eye) : who;
    player.current = Companions.mount(host.current, { who: id, size, line: false });
    return () => { player.current.stop(); host.current?.replaceChildren(); };
  }, [who, shape, eye, size]);
  useEffect(() => {
    const p = player.current;
    const actions = Companions.actsOf(p.who);
    p.play(actions[action] ? action : 'idle', { then: actions[then] ? then : 'idle' });
  }, [who, shape, eye, size, action, then]);
  useEffect(() => {
    if (!lookAt) { player.current.look(null); return; }
    const follow = () => {
      const scene = host.current?.closest('.character-shelf, .character-pair'), sel = `[data-character="${lookAt}"]`;
      // 書櫃彩蛋的夥伴不在同一個框裡，往外到整個書櫃找
      const target = scene?.querySelector(sel) || host.current?.closest('.shelf')?.querySelector(sel);
      if (!target) return;
      const r = target.getBoundingClientRect();
      player.current.look(r.left + r.width / 2, r.top + r.height * .4);
    };
    follow();
    const id = setInterval(follow, 300);
    return () => clearInterval(id);
  }, [who, shape, eye, size, lookAt]);
  return html`<span class="character-actor" data-character=${who} style=${{ width: size * 520 / 590 + 'px', height: size + 'px' }} role="img" aria-label=${label || (who === 'me' ? '我的角色' : COMPANION_NAMES[who] || who)} ref=${host}></span>`;
}

export function CharacterPair({ avatar, action = 'wait', who = 'aki', message, studentAction = 'wait' }) {
  return html`<div class="character-pair">
    <${AnimatedCharacter} who="me" avatar=${avatar} action=${studentAction} size=${94} lookAt=${who} />
    <${AnimatedCharacter} who=${who} action=${action} then=${['ask', 'askB', 'askC'].includes(action) ? 'wait' : 'idle'} size=${120} lookAt="me" />
    ${message && html`<p class="character-bubble" role="status">${message}</p>`}
  </div>`;
}

export function WelcomeCharacter({ avatar, who, onContinue }) {
  return html`<section class="character-welcome">
    <${CharacterPair} avatar=${avatar} who=${who} action=${who === 'mimo' ? 'hello' : 'wave'} studentAction="wave" message=${`Hello，我是${COMPANION_NAMES[who] || '阿奇'}，很高興認識你！`} />
    <button class="btn" onClick=${onContinue}>進入書櫃</button>
  </section>`;
}

/* 躲在面板後面時藏多深：每個角色的臉離腳底不一樣（21～73px），
   臉的下緣至少留 18px 在面板上緣之上，最多藏身體的三分之一。回傳 layout px */
const FACE_CLEAR = 18;
function peekOf(actor) {
  const all = actor?.querySelector('.all'), head = actor?.querySelector('.head');
  if (!all || !head) return null;
  const a = actor.getBoundingClientRect(), s = a.height / actor.offsetHeight || 1, b = all.getBoundingClientRect(), f = head.getBoundingClientRect();
  const bodyH = b.height / s, faceToFeet = (b.bottom - f.bottom) / s;
  return { under: (a.bottom - b.bottom) / s, bodyH, depth: Math.max(4, Math.min(bodyH / 3, faceToFeet - FACE_CLEAR)) };
}

export function ShelfCharacter({ avatar, live, classId, message, onProfile, onLocate, visit }) {
  const who = message ? 'pebble' : 'aki';
  const [responding, setResponding] = useState(false);
  const profile = useRef();
  // 子元件的 effect 先跑，這時角色已經畫好第一格，可以量臉的位置
  useEffect(() => {
    const btn = profile.current, peek = peekOf(btn?.querySelector('.character-actor'));
    if (peek) btn.style.setProperty('--peek', (peek.under + peek.depth).toFixed(1) + 'px');
  }, [avatar?.shape, avatar?.eye]);
  useEffect(() => {
    setResponding(false);
    if (!live) return;
    const start = setTimeout(() => setResponding(true), 900);
    const end = setTimeout(() => setResponding(false), 2600);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, [live, classId, message]);
  return html`<div class="character-shelf">
    ${live && html`<div class="character-shelf-guest"><button class="character-locate" onClick=${onLocate} aria-label="找到上課課本"><${AnimatedCharacter} key=${classId + ':' + (message || '')} who=${who} action=${message ? 'runPoint' : 'wave'} size=${90} lookAt="me" /></button><button class="character-bubble" onClick=${onLocate} aria-label="找到上課課本"><span role="status">${message || CHARACTER_LINES.class}</span></button></div>`}
    <button class="character-profile-button" onClick=${onProfile} aria-label="學習紀錄" ref=${profile}>
      <${AnimatedCharacter} who="me" avatar=${avatar} size=${140} action=${responding || (!live && visit?.greet) ? 'wave' : 'idle'} lookAt=${live ? who : visit ? 'visitor' : null} />
    </button>
  </div>`;
}

/* ───────── 書櫃彩蛋：沒上課時，夥伴偶爾出來跑一段 ─────────
   cover：從課本封面後面探頭、縮回去、衝出來，停一下張望，再跑到定點做招牌動作，最後跑回封面後面。
   edge：從白色面板上緣後面冒出來，張望一下，沿著上緣跑一段，做招牌動作，再沉回面板後面。
   角色素材只會「從左邊跑進來」和「往左邊跑出去」，所以路線都是由左往右。 */
const VISITORS = ['aki', 'nonnon', 'pebble', 'mimo', 'fern'];
const VISIT_SIZE = 140;
// 走到定點後的招牌動作：[動作, 秒數]；沒寫秒數就演完為止
const SIGNATURE = {
  aki: [['startle'], ['wave']],
  nonnon: [['lie', 2.4], ['wake']],
  pebble: [['nod'], ['music', 3.6]],
  mimo: [['gift']],
  fern: [['hide'], ['wave']],
};
const reducedMotion = () => Companions.reduce ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
// 跑進來、煞車、小跳一下轉回正面：跟各自的 runPoint 同一套跑法，拿掉指東西那段
function withArrive(who) {
  const acts = Companions.actsOf(who);
  if (!acts.arrive) {
    const rp = acts.runPoint;
    acts.arrive = { dur: 1.5, stop: .5, flip: 1.08, run: rp.run, mood: rp.mood, blink: [1.3], t: {
      rot: [[.5, 11], [.66, -15, 'out'], [.84, -10, 'sine'], [1.02, 0, 'io']],
      by: [[.5, 0], [.64, 24, 'out'], [.84, 16, 'sine'], [1, 0, 'io'], [1.07, 12, 'out'], [1.17, -6, 'out'], [1.29, 4, 'io'], [1.4, 0, 'io']] } };
  }
  return acts;
}

export function useShelfVisitor({ enabled, mode = 'cover', play = 0 }) {
  const [visit, setVisit] = useState(null);
  const next = useRef(0), seen = useRef(false), lastPlay = useRef(play);
  const start = () => setVisit(v => v && !v.leaving ? v : { id: Date.now(), who: VISITORS[next.current++ % VISITORS.length], mode });
  useEffect(() => {
    if (!enabled || visit || reducedMotion()) return;
    // 第一次 25～40 秒，之後每 45～90 秒
    const wait = (seen.current ? 45 + Math.random() * 45 : 25 + Math.random() * 15) * 1000;
    const id = setTimeout(() => { seen.current = true; if (typeof document !== 'undefined' && document.hidden) setVisit(null); else start(); }, wait);
    return () => clearTimeout(id);
  }, [enabled, visit, mode]);
  useEffect(() => {
    if (play === lastPlay.current) return;
    lastPlay.current = play;
    if (enabled && !reducedMotion()) { seen.current = true; start(); }
  }, [play]);
  useEffect(() => { if (!enabled) setVisit(v => v && { ...v, leaving: true }); }, [enabled]);
  return {
    visit,
    done: () => setVisit(null),
    greet: on => setVisit(v => v && v.greet !== on ? { ...v, greet: on } : v),
  };
}

export function ShelfVisitor({ visit, onDone, onGreet }) {
  const layer = useRef(), box = useRef(), host = useRef(), ctl = useRef(null);
  useEffect(() => {
    const L = layer.current, B = box.current, shelf = L.closest('.shelf');
    const c = { leaving: false, quit: null };
    const leave = new Promise(res => { c.quit = () => { c.leaving = true; res(); }; });
    ctl.current = c;
    const timers = new Set();
    // sleep 一定等滿（退場動畫用）；wait 遇到上課會提早結束
    const sleep = ms => new Promise(res => { const id = setTimeout(() => { timers.delete(id); res(); }, ms); timers.add(id); });
    const wait = ms => Promise.race([sleep(ms), leave]);
    const acts = withArrive(visit.who);
    const player = Companions.mount(host.current, { who: visit.who, size: VISIT_SIZE, line: false });
    const play = (name, opts = {}) => new Promise(res => {
      player.play(name, { ...opts, onend: res });
      player.frame(performance.now() / 1000); // 換位置的這一格就畫好起跑點，不會閃一下
    });
    // 循環的動作沒有結尾，用秒數收；要離場時立刻收
    const perform = async ([name, sec]) => {
      if (!acts[name] || c.leaving) return;
      if (acts[name].loop || sec) { player.play(name); await wait((sec || acts[name].dur) * 1000); }
      else await Promise.race([play(name), leave]);
    };
    const scale = L.getBoundingClientRect().width / L.offsetWidth || 1;
    const rel = el => { const a = el.getBoundingClientRect(), b = L.getBoundingClientRect();
      return { left: (a.left - b.left) / scale, right: (a.right - b.left) / scale, top: (a.top - b.top) / scale, bottom: (a.bottom - b.top) / scale, width: a.width / scale, height: a.height / scale }; };
    const W = VISIT_SIZE * 520 / 590, feet = (Companions.RIG[visit.who].ground + 300) / 590;
    const me = shelf?.querySelector('.character-profile-button .character-actor');
    const lookAtEl = el => { if (!el) return player.look(null); const r = el.getBoundingClientRect(); player.look(r.left + r.width / 2, r.top + r.height * .45); };
    const place = (x, top) => { B.style.transition = 'none'; B.style.transform = ''; B.style.left = x - W / 2 + 'px'; if (top != null) B.style.top = top + 'px'; };
    const slide = (tf, sec, ease) => { B.getBoundingClientRect(); B.style.transition = `transform ${sec}s ${ease}`; B.style.transform = tf; };
    let ended = false;
    const finish = () => { if (ended) return; ended = true; B.style.visibility = 'hidden'; player.stop(); onGreet(false); onDone(); };
    const view = (L.closest('.stage') || document.documentElement).getBoundingClientRect();
    const inView = r => r.top >= view.top && r.bottom <= view.bottom - 8;

    async function viaCover() {
      const panel = L.closest('.shelf-panel');
      const books = [...panel.querySelectorAll('.bk')];
      const picks = books.map(bk => {
        const cover = bk.querySelector('.bk-cover'), grid = bk.closest('.bk-grid');
        if (!cover || !grid || !inView(cover.getBoundingClientRect())) return null;
        const r = rel(cover), g = rel(grid);
        // 右邊同一排還有別本書就沒有空地
        if (books.some(o => o !== bk && Math.abs(rel(o).top - rel(bk).top) < 4 && rel(o).left > r.left)) return null;
        const free = g.right - r.right;
        return free >= 240 ? { r, free } : null;
      }).filter(Boolean);
      if (!picks.length) return finish();
      const { r, free } = picks[Math.floor(Math.random() * picks.length)];
      const top = r.bottom - VISIT_SIZE * feet, home = r.left + r.width / 2;
      // 夥伴跑得慢（約每秒 100px），路線拉太長整段會超過 20 秒
      const far = r.right + Math.min(free - 70, 300), near = far - r.right > 230 ? r.right + 110 : null;
      // 探頭：從封面右緣露出半張臉，看一下自己的角色再縮回去
      place(r.right - 44, top); player.play('idle'); B.style.visibility = 'visible';
      slide('translateX(40px)', .6, 'cubic-bezier(.3,.8,.4,1)'); lookAtEl(me);
      await wait(1700);
      slide('translateX(0)', .28, 'ease-in'); player.look(null);
      await sleep(c.leaving ? 300 : 700);
      if (c.leaving) return finish();
      let at = home;
      for (const spot of [near, far].filter(Boolean)) {
        if (c.leaving) break;
        place(spot); await play('arrive', { from: spot - at }); at = spot;
        if (c.leaving) break;
        if (spot === near) { // 中途停下來張望
          lookAtEl(panel.querySelector('.bk-cover')); await wait(800);
          lookAtEl(me); await wait(900); player.look(null);
        }
      }
      if (!c.leaving) {
        lookAtEl(me); onGreet(true);
        for (const step of SIGNATURE[visit.who]) await perform(step);
        player.look(null);
      }
      await play('leave', { from: at - home });
      finish();
    }

    async function viaEdge() {
      const panel = shelf?.querySelector('.shelf-panel');
      const pr = panel && panel.getBoundingClientRect();
      if (!panel || !inView({ top: pr.top - VISIT_SIZE * scale, bottom: pr.top + 40 })) return finish();
      const p = rel(panel), tabs = [...L.parentElement.querySelectorAll(':scope > button')], mine = me && rel(me);
      const startX = (tabs.length ? Math.max(...tabs.map(t => rel(t).right)) : p.left) + 110, endX = (mine ? mine.left : p.right) - 110;
      if (endX - startX < 200) return finish();
      // 下半身躲在面板後面，深度跟自己的角色同一套算法（臉留在上緣之上）
      place(startX, 0); B.style.visibility = 'hidden'; player.play('idle');
      const { bodyH, depth } = peekOf(host.current), hidden = bodyH - depth + 12;
      B.style.top = p.top + depth - VISIT_SIZE * feet + 'px';
      const x1 = startX + Math.random() * Math.max(0, (endX - startX) * .35), x2 = Math.min(endX, x1 + 280 + Math.random() * 160);
      place(x1); B.style.transform = `translateY(${hidden}px)`; B.style.visibility = 'visible';
      slide('translateY(0)', .55, 'cubic-bezier(.25,1.35,.5,1)');
      await wait(700);
      if (!c.leaving) { lookAtEl(tabs[0]); await wait(700); lookAtEl(me); await wait(800); player.look(null); }
      if (!c.leaving) {
        place(x2); await play('arrive', { from: x2 - x1 });
        if (!c.leaving) { lookAtEl(me); onGreet(true); for (const step of SIGNATURE[visit.who]) await perform(step); player.look(null); }
      }
      slide(`translateY(${hidden}px)`, .4, 'cubic-bezier(.5,0,.8,.4)');
      await sleep(450);
      finish();
    }

    (visit.mode === 'edge' ? viaEdge : viaCover)().catch(e => { console.error(e); finish(); });
    const node = host.current;
    return () => { c.leaving = true; ended = true; timers.forEach(clearTimeout); player.stop(); node?.replaceChildren(); };
  }, [visit.id]);
  useEffect(() => { if (visit.leaving) ctl.current?.quit(); }, [visit.leaving]);
  return html`<div class="shelf-visitor-layer" ref=${layer} aria-hidden="true">
    <div class="shelf-visitor" ref=${box}><span class="character-actor" data-character="visitor" ref=${host}></span></div>
  </div>`;
}

// Local display history avoids animation restarts when BroadcastChannel replaces S.
// No timers mutate synchronized task objects. Each student view owns its elapsed time.
export function FloatingCharacters({ children }) {
  const host = useRef();
  useEffect(() => {
    const el = host.current, reader = el.closest('.reader');
    if (!reader) return;
    const position = () => {
      const bounds = reader.getBoundingClientRect();
      if (!bounds.width || !reader.clientWidth) return;
      const sx = bounds.width / reader.clientWidth, sy = bounds.height / reader.clientHeight;
      // A dialog already obscures the page. Otherwise protect the reading/drawing area too.
      const modal = reader.querySelector('[role="dialog"]');
      const selector = '[role="dialog"], .rail, .topbar, .timer-card, .pop, .notice' + (modal ? '' : ', .sheet');
      const blockers = [...reader.querySelectorAll(selector)].filter(node => !el.contains(node)).map(node => {
        const r = node.getBoundingClientRect();
        return { left: (r.left - bounds.left) / sx, right: (r.right - bounds.left) / sx,
          top: (r.top - bounds.top) / sy, bottom: (r.bottom - bounds.top) / sy, width: r.width, height: r.height };
      }).filter(r => r.width && r.height);
      const spot = characterPlacement(reader.clientWidth, reader.clientHeight, blockers);
      el.style.visibility = spot ? 'visible' : 'hidden';
      if (spot) {
        el.style.left = spot.x + 'px'; el.style.top = spot.y + 'px';
        el.style.transform = `scale(${spot.scale})`;
      }
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(reader);
    // Also follows dialog content, entrance transitions and newly opened panels.
    const id = setInterval(position, 100);
    return () => { observer.disconnect(); clearInterval(id); };
  }, []);
  return html`<div class="student-character-dock" ref=${host}>${children}</div>`;
}

export function TaskCompanion({ task, timer, avatar, seat, active, editing }) {
  const [cue, setCue] = useState(null);
  const submitted = hasSubmitted(task, seat);
  useEffect(() => {
    if (!active || !task || !['collecting', 'closed'].includes(task.status)) { setCue(null); return; }
    let memory = taskMemories.get(task.id);
    if (!memory) { memory = { enteredAt: Date.now(), encouraged: false, waitAt: null, encouragementAt: null }; taskMemories.set(task.id, memory); }
    // Returning to edit ends the reflection prompt, even if it was still speaking.
    if (editing && memory.waitAt !== null) memory.waitFinished = true;
    const update = () => {
      const now = Date.now();
      let next = null;
      if (submitted && !editing) {
        if (memory.waitAt === null) memory.waitAt = now;
        const asking = !memory.waitFinished && now - memory.waitAt < 7000;
        next = { action: asking ? (task.type === 'choice' ? 'askC' : 'ask') : 'wait', studentAction: 'wait', message: asking ? (task.type === 'choice' ? CHARACTER_LINES.wait : '已送出，等老師講解。') : '', key: task.id + ':wait' };
      } else if (task.status === 'collecting') {
        if (encouragementDue({ task, timer, now, enteredAt: memory.enteredAt, submitted, seen: memory.encouraged })) {
          memory.encouraged = true; memory.encouragementAt = now;
        }
        if (memory.encouragementAt !== null && now - memory.encouragementAt < 12000 && !submitted) {
          next = { who: 'mimo', action: 'fist', studentAction: 'idle', message: CHARACTER_LINES.encourage, key: task.id + ':encourage' };
        } else if (!submitted && now - memory.enteredAt < 8000) {
          next = { action: 'wave', studentAction: 'idle', message: CHARACTER_LINES.task, key: task.id + ':new' };
        }
      }
      setCue(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [task?.id, task?.status, task?.limit, timer?.endAt, timer?.paused, timer?.done, timer?.taskId, submitted, active, editing]);
  if (!cue || !active || !task || !['collecting', 'closed'].includes(task.status) || !cue.key.startsWith(task.id + ':')) return null;
  return html`<${FloatingCharacters}><${CharacterPair} key=${cue.key} who=${cue.who || 'aki'} avatar=${avatar} action=${cue.action} message=${cue.message} studentAction=${cue.studentAction} /></${FloatingCharacters}>`;
}

export function ResultCharacters({ avatar, kind }) {
  return html`<${CharacterPair} avatar=${avatar} action=${kind === 'right' ? 'cheer' : 'fist'} studentAction=${kind === 'right' ? 'cheer' : 'idle'} message=${CHARACTER_LINES[kind]} />`;
}
