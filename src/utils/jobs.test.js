import { describe, it, expect } from 'vitest';
import { trackJob, outcomeOf, getJobs, markJobsSeen, clearFinishedJobs } from './jobs';

describe('jobs', () => {
  it('a PR or verified fix is done; anything else failed with its reason', () => {
    expect(outcomeOf({ pr_url: 'https://g/pr/7' })).toEqual({ status: 'done', prUrl: 'https://g/pr/7' });
    expect(outcomeOf({ status: 'verified' }).status).toBe('done');
    expect(outcomeOf({ duplicate: true }).status).toBe('done');
    expect(outcomeOf({ error: 'Build failed' })).toEqual({ status: 'failed', error: 'Build failed' });
    expect(outcomeOf(undefined).status).toBe('failed');
  });

  it('lists a job while running, records how it ended, and passes the result through', async () => {
    let finish;
    const p = trackJob('Fix: Button has no name', new Promise(r => { finish = r; }));
    expect(getJobs()[0]).toMatchObject({ label: 'Fix: Button has no name', status: 'running' });
    finish({ pr_url: 'https://g/pr/9' });
    await expect(p).resolves.toEqual({ pr_url: 'https://g/pr/9' });
    expect(getJobs()[0]).toMatchObject({ status: 'done', prUrl: 'https://g/pr/9', seen: false });

    await expect(trackJob('b', Promise.reject(new Error('net')))).rejects.toThrow('net');
    expect(getJobs()[0]).toMatchObject({ status: 'failed', error: 'Could not reach the server' });

    markJobsSeen();
    expect(getJobs().every(j => j.seen)).toBe(true);
    clearFinishedJobs();
    expect(getJobs()).toEqual([]);
  });
});
