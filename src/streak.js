import { getAll } from './db.js';
import { todayKey, dateKey } from './util.js';

export async function computeStreaks() {
  const days = (await getAll('days')).filter((d) => d.done);
  const doneSet = new Set(days.map((d) => d.date));
  let current = 0;
  const today = todayKey();
  let cursor = doneSet.has(today) ? today : dateKey(new Date(Date.now() - 86400000));
  const seen = new Set();
  while (doneSet.has(cursor) && !seen.has(cursor)) {
    seen.add(cursor);
    current++;
    cursor = dateKey(new Date(new Date(cursor + 'T12:00:00').getTime() - 86400000));
  }
  let best = 0;
  let run = 0;
  const sorted = [...doneSet].sort();
  let prev = null;
  for (const d of sorted) {
    if (prev && new Date(d + 'T12:00:00').getTime() - new Date(prev + 'T12:00:00').getTime() === 86400000) run++;
    else run = 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best, doneDays: doneSet.size };
}

export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const startDow = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(dateKey(new Date(year, month, d)));
  return cells;
}
