import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createIndexedDbRepository } from '@/data/indexedDbRepository';
import { createMemoryRepository } from '@/data/memoryRepository';
import type { SessionRepository } from '@/data/repository';
import { FakeStore, FakeTime, assess, boot, epi, epiCard, req } from './helpers';

const PEA = { circulation: 'ABSENT', rhythm: 'ORGANIZED_OTHER' } as const;
let n = 0;
let open: () => Promise<SessionRepository>;
let time: FakeTime;
let tab: FakeStore;
beforeEach(() => {
    const name = `session-${++n}`;
    open = () => createIndexedDbRepository(name);
    time = new FakeTime();
    tab = new FakeStore();
});

describe('recording', () => {
    it('starts the session and first assessment together', async () => {
        const c = await boot(open, time, tab);
        expect(c.getSnapshot().state).toBeNull();
        expect(await epi(c)).toMatchObject({ ok: false, error: 'NO_SESSION' });
        expect(await assess(c, PEA)).toEqual({ ok: true, duplicate: false });
        expect(c.getSnapshot().ledger.map((e) => e.type)).toEqual([
            'START_CASE',
            'ASSESS_CONFIRMED',
            'CPR_STARTED',
        ]);
    });

    it('rapid repeated taps create one event', async () => {
        const c = await boot(open, time, tab);
        await assess(c, PEA);
        const id = req();
        const results = await Promise.all([epi(c, id), epi(c, id), epi(c, id)]);
        expect(results.map((r) => r.ok && r.duplicate)).toEqual([false, true, true]);
        expect(c.view()!.counts.epiArrestDosesEpisode).toBe(1);
    });

    it('never shows an event that could not be saved', async () => {
        const memory = createMemoryRepository();
        let broken = false;
        const flaky: SessionRepository = {
            ...memory,
            append: (...args) =>
                broken ? Promise.reject(new Error('disk full')) : memory.append(...args),
        };
        const c = await boot(async () => flaky, time, tab);
        await assess(c, PEA);
        broken = true;
        expect(await epi(c)).toMatchObject({ ok: false, error: 'STORAGE' });
        expect(c.getSnapshot().saveFailed).toBe(true);
        expect(c.view()!.counts.epiArrestDosesEpisode).toBe(0);
        await c.continueWithoutSaving();
        expect((await epi(c)).ok).toBe(true);
        expect(c.getSnapshot()).toMatchObject({ storage: 'MEMORY', saveFailed: false });
    });

    it('still opens without storage when the clinician chooses to', async () => {
        const c = await boot(() => Promise.reject(new Error('blocked')), time, tab);
        expect(c.getSnapshot().status).toBe('STORAGE_FAILED');
        await c.continueWithoutSaving();
        expect((await assess(c, PEA)).ok).toBe(true);
    });

    it('two tabs cannot overwrite each other', async () => {
        const a = await boot(open, time, tab);
        await assess(a, PEA);
        const b = await boot(open, time, tab);
        await epi(a);
        expect(await b.submit(req(), { kind: 'NOTE', text: 'late tab' })).toMatchObject({
            ok: false,
            error: 'CONFLICT',
        });
        expect(b.view()!.counts.epiArrestDosesEpisode).toBe(1);
        expect((await b.submit(req(), { kind: 'NOTE', text: 'second try' })).ok).toBe(true);
    });
});

describe('time and recovery', () => {
    it('sleeping in the background does not lose or multiply reminders', async () => {
        const c = await boot(open, time, tab);
        await assess(c, PEA);
        await epi(c);
        time.advance(900);
        c.tick();
        expect(c.getSnapshot().clockQuality).toBe('MONOTONIC_OK');
        expect(epiCard(c)).toMatchObject({ status: 'DUE', overdueMs: 720_000 });
        expect(c.getSnapshot().ledger).toHaveLength(4);
    });

    it('a quick reload keeps exact timing', async () => {
        const a = await boot(open, time, tab);
        await assess(a, PEA);
        await epi(a);
        time.advance(60);
        a.tick();
        time.advance(3);
        time.m = 0;
        const b = await boot(open, time, tab);
        expect(b.getSnapshot().clockQuality).toBe('MONOTONIC_OK');
        expect(epiCard(b)).toMatchObject({ status: 'WAIT', waitMs: 117_000 });
    });

    it.each([
        ['closed tab or process kill', () => (tab = new FakeStore())],
        [
            'long gap or reboot',
            () => {
                time.advance(120);
                time.m = 0;
            },
        ],
        ['device clock moved back', () => (time.w -= 3_600_000)],
    ])('%s: restores history and asks for the time', async (_label, disturb) => {
        const a = await boot(open, time, tab);
        await assess(a, PEA);
        await epi(a);
        a.tick();
        disturb();
        const b = await boot(open, time, tab);
        expect(b.getSnapshot().ledger).toHaveLength(4);
        expect(b.getSnapshot().clockQuality).toBe('RECONCILE');
        expect(epiCard(b)).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'T04' });
        expect(b.view()!.clocks.epi.state).toBe('UNRELIABLE');
        expect(await b.reconcile(req(), 200_000)).toMatchObject({ ok: true });
        expect(epiCard(b)).toMatchObject({ status: 'DUE', overdueMs: 20_000 });
    });

    it('a clock change while running is detected, and treatment can still be recorded', async () => {
        const c = await boot(open, time, tab);
        await assess(c, PEA);
        time.advance(30);
        time.w += 3_600_000;
        c.tick();
        expect(c.getSnapshot().clockQuality).toBe('RECONCILE');
        expect((await epi(c)).ok).toBe(true);
        expect(c.getSnapshot().ledger.at(-1)!.timeCertain).toBe(false);
        time.advance(10);
        expect(await c.reconcile(req(), 5_000)).toMatchObject({ ok: false, error: 'INVALID_TIME' });
        expect(await c.reconcile(req(), 40_000)).toMatchObject({ ok: true });
        expect(epiCard(c)).toMatchObject({ status: 'WAIT', waitMs: 170_000 });
    });

    it('a restored reconciliation keeps its offset', async () => {
        const a = await boot(open, time, tab);
        await assess(a, PEA);
        await epi(a);
        time.w += 3_600_000;
        a.tick();
        await a.reconcile(req(), 60_000);
        a.tick();
        time.advance(5);
        const b = await boot(open, time, tab);
        expect(epiCard(b)).toMatchObject({ status: 'WAIT', waitMs: 115_000 });
    });
});

describe('settings and data', () => {
    it('locks profiles during a session and uses them for the next one', async () => {
        const c = await boot(open, time, tab);
        await assess(c, PEA);
        expect(await c.updateSettings({ deviceProfileId: 'DEVICE_NOT_IDENTIFIED' })).toMatchObject({
            error: 'LOCKED',
        });
        expect((await c.updateSettings({ sound: true })).ok).toBe(true);
        expect(await c.resetData()).toMatchObject({ error: 'LOCKED' });
        await c.submit(req(), { kind: 'END', reason: 'Scenario complete' });
        c.clearEnded();
        await c.updateSettings({ deviceProfileId: 'DEVICE_NOT_IDENTIFIED' });
        await assess(c, { circulation: 'ABSENT', rhythm: 'VF' });
        expect(c.view()!.recommendation.energy).toEqual({ kind: 'DEVICE_PROTOCOL_REQUIRED' });
        expect(await c.listSessions()).toHaveLength(2);
        expect(await c.exportData()).toHaveLength(2);
    });
    it('settings survive a restart', async () => {
        const a = await boot(open, time, tab);
        await a.updateSettings({ largeText: true });
        expect((await boot(open, time, tab)).getSnapshot().settings.largeText).toBe(true);
    });
});
