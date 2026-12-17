// FigJam 23:79 / 28:379. Pure rules, shared by the UI and command-line tests.
export const CHARACTER_LINES = {
  class: '要上課囉！今天會學什麼呢？',
  task: '有新題目囉。',
  encourage: '你可以的，加油～～～',
  wait: '你剛剛為什麼會選這個答案呢？',
  right: '答對了！你是怎麼想到的？',
  wrong: '咦，答錯了？聽聽看老師怎麼說喔。',
};

export function hasSubmitted(task, seat) {
  if (!task) return false;
  const field = { choice: 'answers', text: 'texts', voice: 'voices', shot: 'subs' }[task.type];
  return !!task[field]?.[seat];
}

export function encouragementDue({ task, timer, now, enteredAt, submitted, seen }) {
  if (!task || task.status !== 'collecting' || submitted || seen) return false;
  if (task.limit) {
    if (task.limit < 30 || !timer || timer.taskId !== task.id || timer.done || timer.paused) return false;
    const remaining = (timer.endAt - now) / 1000;
    return remaining > 0 && remaining <= 30;
  }
  return now - enteredAt >= 60_000;
}

export function resultKind(task, seat) {
  if (!task || task.type !== 'choice' || !task.correct) return null;
  if (!task.answers[seat]) return 'none';
  return task.answers[seat] === task.correct ? 'right' : 'wrong';
}
