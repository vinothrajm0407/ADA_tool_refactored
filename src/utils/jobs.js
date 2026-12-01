import { useEffect, useState, useSyncExternalStore } from 'react';

// Long fixes (Auto Fix, Fix all, Fix at the source) take minutes. Every one goes
// through trackJob, so people can leave the page: the header bell lists what is
// running and what finished, and the browser shows a notice if the tab is hidden.
// Module-level, so it survives moving between pages.
// ponytail: in memory only — a page reload forgets the list (the fix itself still
// lands in Fix History); persist it server-side if people ask for history here.
let jobs = [];
let nextId = 1;
const listeners = new Set();
const emit = () => listeners.forEach(l => l());

function set(id, patch) {
  jobs = jobs.map(j => (j.id === id ? { ...j, ...patch } : j));
  emit();
}

export function outcomeOf(data) {
  if (data?.pr_url || data?.duplicate || data?.status === 'verified') return { status: 'done', prUrl: data.pr_url || null };
  return { status: 'failed', error: data?.error || data?.message || 'The fix did not finish' };
}

function notify(job) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
    new Notification(job.status === 'done' ? 'Fix ready' : 'Fix did not finish', {
      body: job.status === 'done' ? `${job.label}${job.prUrl ? ' — pull request opened' : ''}` : `${job.label}: ${job.error}`,
    });
  } catch { /* notices blocked */ }
}

// promise resolves to the endpoint's JSON; returned unchanged so callers keep their logic.
export function trackJob(label, promise) {
  const id = nextId++;
  jobs = [{ id, label, status: 'running', startedAt: Date.now(), seen: false }, ...jobs].slice(0, 20);
  emit();
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ }
  return promise.then(
    data => { set(id, { ...outcomeOf(data), endedAt: Date.now() }); notify(jobs.find(j => j.id === id)); return data; },
    err => { set(id, { status: 'failed', error: 'Could not reach the server', endedAt: Date.now() }); notify(jobs.find(j => j.id === id)); throw err; },
  );
}

export function markJobsSeen() {
  if (jobs.some(j => !j.seen && j.status !== 'running')) {
    jobs = jobs.map(j => (j.status === 'running' ? j : { ...j, seen: true }));
    emit();
  }
}

export function clearFinishedJobs() {
  jobs = jobs.filter(j => j.status === 'running');
  emit();
}

const subscribe = l => { listeners.add(l); return () => listeners.delete(l); };
export const getJobs = () => jobs;
export const useJobs = () => useSyncExternalStore(subscribe, getJobs);

// "1:05" since `since`, ticking every second while mounted.
export function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
