import { $, h } from './util.js';
import { allSettings, dayProgress } from './queue.js';
import { computeStreaks } from './streak.js';

const MSG = {
  start: [
    'Kleine Ration, große Wirkung – fang mit ein paar Fotos an! 📸',
    'Heute ein Prozent weniger Chaos. Los geht\'s! ✨',
    'Dein zukünftiges Ich sagt Danke für jedes aussortierte Foto. 🙌'
  ],
  progress: [
    'Guter Lauf! Weiter so! 💪',
    'Schon ein gutes Stück geschafft. 🚀',
    'Du kommst in Fahrt! 🔥'
  ],
  almost: [
    'Nur noch ein paar – du schaffst das! 🎯',
    'Fast geschafft! Gleich ist der Tag erledigt. ✅',
    'Der Endspurt zählt! 🏁'
  ],
  done: [
    'Geschafft! Heute erledigt – genieß den Rest des Tages! 🎉',
    'Tagesration erledigt. Stolz sein! 🌟',
    'Erledigt! Deine Fotos werden jeden Tag übersichtlicher. 🧹'
  ],
  streak: [
    'Streak! Jeden Tag ein Stück weiter – das macht süchtig (positiv)! 🔥',
    'Unglaublich: Du sortierst jeden Tag! Weiter so! 🏆'
  ],
  missed: [
    'Gestern war was dazwischen – heute starten wir neu! 🌱',
    'Kein Stress: Jeder Tag ist eine neue Chance. 💙'
  ],
  reminder: [
    'Erinnerung: Deine heutige Foto-Ration wartet noch! ⏰',
    'Kurze Pause = perfekt für ein paar Swipes. 👉👈'
  ]
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function messageFor(context, progress = 0) {
  if (context === 'done') return pick(MSG.done);
  if (context === 'streak') return pick(MSG.streak);
  if (context === 'missed') return pick(MSG.missed);
  if (context === 'reminder') return pick(MSG.reminder);
  if (progress >= 0.8) return pick(MSG.almost);
  if (progress > 0) return pick(MSG.progress);
  return pick(MSG.start);
}

export function toast(msg, ms = 3200) {
  const root = $('#toast-root');
  if (!root) return;
  const el = h('div', { class: 'toast' }, msg);
  root.append(el);
  setTimeout(() => el.remove(), ms);
}

export async function ensureNotificationPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    const r = await Promise.race([
      Notification.requestPermission(),
      new Promise((res) => setTimeout(() => res(Notification.permission), 3000))
    ]);
    return r === 'granted';
  } catch (e) { return false; }
}

export async function notify(title, body) {
  const settings = await allSettings();
  if (!settings.notify) return;
  if (!(await ensureNotificationPermission())) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'motivation' });
    else new Notification(title, { body });
  } catch (e) {}
}

let reminderTimer = null;

export function scheduleReminder() {
  clearTimeout(reminderTimer);
  reminderTimer = null;
  (async () => {
    const settings = await allSettings();
    if (!settings.notify || !settings.reminderTime) return;
    const [hh, mm] = settings.reminderTime.split(':').map(Number);
    const now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    const delay = at.getTime() - now.getTime();
    if (delay <= 0) return;
    reminderTimer = setTimeout(async () => {
      const { decided, quota } = await dayProgress();
      if (quota > 0 && decided < quota) {
        await notify('Foto-Sortierer ⏰', messageFor('reminder') + ` (${decided}/${quota} erledigt)`);
      }
    }, delay);
  })();
}

export async function checkMotivationOnOpen() {
  const settings = await allSettings();
  if (!settings.notify || !settings.motivate) return;
  const { decided, quota, done } = await dayProgress();
  if (quota === 0) return;
  const key = `ft-notified-${new Date().toISOString().slice(0, 10)}`;
  if (done) {
    if (localStorage.getItem(key) === 'done') return;
    localStorage.setItem(key, 'done');
    const streak = await computeStreaks();
    await notify('Streak 🔥', `${streak.current} Tag(e) in Folge! Tagesration erledigt (${decided}/${quota}).`);
  } else {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, 'open');
    setTimeout(async () => {
      const p = await dayProgress();
      if (!p.done && p.quota > 0) {
        const prog = p.quota ? p.decided / p.quota : 0;
        await notify('Foto-Sortierer 📸', `${messageFor('progress', prog)} Heute: ${p.decided}/${p.quota}.`);
      }
    }, 2500);
  }
}

export async function notifyDayCompleted(streak) {
  const milestone = streak > 0 && [3, 7, 14, 21, 30, 50, 100].includes(streak);
  await notify(
    'Tagesration erledigt! 🎉',
    (milestone ? messageFor('streak') : messageFor('done')) + (streak > 1 ? ` Streak: ${streak} Tage 🔥` : '')
  );
}
