import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import htm from 'htm';
import Companions from './companions.js';
import { CHARACTER_LINES, encouragementDue, hasSubmitted } from './character-flow.js';
import { characterPlacement } from './character-placement.js';
import './character.css';

const html = htm.bind(h);
const COMPANION_NAMES = { aki: '阿奇', nonnon: '諾諾', pebble: '大頭', mimo: '咪寶', fern: '小芬' };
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
      const scene = host.current?.closest('.character-shelf, .character-pair');
      const target = scene?.querySelector(`[data-character="${lookAt}"]`);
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

export function ShelfCharacter({ avatar, live, classId, message, onProfile, onLocate }) {
  const who = message ? 'pebble' : 'aki';
  const [responding, setResponding] = useState(false);
  useEffect(() => {
    setResponding(false);
    if (!live) return;
    const start = setTimeout(() => setResponding(true), 900);
    const end = setTimeout(() => setResponding(false), 2600);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, [live, classId, message]);
  return html`<div class="character-shelf">
    ${live && html`<div class="character-shelf-guest"><button class="character-locate" onClick=${onLocate} aria-label="找到上課課本"><${AnimatedCharacter} key=${classId + ':' + (message || '')} who=${who} action=${message ? 'runPoint' : 'wave'} size=${90} lookAt="me" /></button><button class="character-bubble" onClick=${onLocate} aria-label="找到上課課本"><span role="status">${message || CHARACTER_LINES.class}</span></button></div>`}
    <button class="character-profile-button" onClick=${onProfile} aria-label="學習紀錄">
      <${AnimatedCharacter} who="me" avatar=${avatar} size=${78} action=${responding ? 'wave' : 'idle'} lookAt=${live ? who : null} />
    </button>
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
