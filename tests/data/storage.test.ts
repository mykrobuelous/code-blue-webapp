import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { done, openDatabase, type Migration } from '@/data/db';
import { toCsv, toJson } from '@/data/export';
import { createIndexedDbRepository } from '@/data/indexedDbRepository';
import { StorageError, type AppSettings } from '@/data/repository';
import { PROTOCOL, getDeviceProfile, getStockProfile } from '@/domain/profiles';
import { replay } from '@/domain/replay';
import type { CaseEvent } from '@/domain/types';
import { PEA, Sim } from '../sim';

let name = '';
let n = 0;
beforeEach(() => void (name = `test-${++n}`));

const snapshot = {
    protocol: PROTOCOL,
    device: getDeviceProfile('SIM_BIPHASIC_EXAMPLE'),
    stock: getStockProfile('SIM_STOCK_EXAMPLE'),
};
const ledger = () => new Sim().assess(PEA).give('EPINEPHRINE', 1, 'Quoted "reason", here').ledger;
const save = async (events: CaseEvent[], previous: CaseEvent[] = []) =>
    (await createIndexedDbRepository(name)).append(
        previous,
        events,
        replay([...previous, ...events]),
        snapshot
    );

describe('encrypted repository', () => {
    it('restores the exact ledger, snapshot and summary after reopening', async () => {
        const events = ledger();
        expect(await save(events)).toBe('SAVED');
        const again = await createIndexedDbRepository(name);
        expect(await again.loadActive()).toEqual(events);
        expect(await again.loadSnapshot('case-1')).toEqual(snapshot);
        expect(await again.listSessions()).toMatchObject([
            { caseId: 'case-1', ended: false, eventCount: events.length },
        ]);
    });

    it('stores no readable clinical text and a key that cannot be exported', async () => {
        await save(ledger());
        const db = await openDatabase(name);
        for (const store of [...db.objectStoreNames].filter((s) => s !== 'keys')) {
            const rows = await done(db.transaction(store).objectStore(store).getAll());
            for (const row of rows) {
                const text =
                    new TextDecoder('latin1').decode(row.data) +
                    JSON.stringify({ ...row, data: 0, iv: 0 });
                expect(text).not.toMatch(/EPINEPHRINE|ORGANIZED|ASSESS_CONFIRMED|reason/);
            }
        }
        const { key } = await done(db.transaction('keys').objectStore('keys').get('main'));
        await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
    });

    it('rejects duplicates, stale versions and a second active case without writing', async () => {
        const events = ledger();
        await save(events.slice(0, 2));
        expect(await save([events[1]], events.slice(0, 1))).toBe('DUPLICATE');
        expect(await save([{ ...events[2], id: 'other', seq: 2 }], events.slice(0, 1))).toBe(
            'CONFLICT'
        );
        const second = events.slice(0, 1).map((e) => ({ ...e, id: 'x', caseId: 'case-2' }));
        expect(await save(second)).toBe('CONFLICT');
        const repo = await createIndexedDbRepository(name);
        expect(await repo.loadActive()).toHaveLength(2);
        expect(await repo.listSessions()).toHaveLength(1);
    });

    it('reports tampered or swapped records instead of loading them', async () => {
        await save(ledger());
        const db = await openDatabase(name);
        const rows = await done(db.transaction('events').objectStore('events').getAll());
        db.transaction('events', 'readwrite')
            .objectStore('events')
            .put({ ...rows[0], data: rows[1].data, iv: rows[1].iv });
        await expect((await createIndexedDbRepository(name)).loadActive()).rejects.toThrow(
            StorageError
        );
    });

    it('keeps settings and clears sessions on reset', async () => {
        const repo = await createIndexedDbRepository(name);
        const settings = { sound: true } as AppSettings;
        await repo.saveSettings(settings);
        await save(ledger());
        await repo.reset();
        expect(await repo.loadActive()).toBeNull();
        expect(await repo.loadSettings()).toEqual(settings);
    });
});

it('runs each schema migration once and keeps data', async () => {
    const ran: number[] = [];
    const v1: Migration = (db) => {
        ran.push(1);
        db.createObjectStore('a');
    };
    const v2: Migration = (db) => {
        ran.push(2);
        db.createObjectStore('b');
    };
    const first = await openDatabase(name, [v1]);
    await done(first.transaction('a', 'readwrite').objectStore('a').put('kept', 'k'));
    first.close();
    const second = await openDatabase(name, [v1, v2]);
    expect(ran).toEqual([1, 2]);
    expect(await done(second.transaction('a').objectStore('a').get('k'))).toBe('kept');
});

describe('export', () => {
    it('JSON carries the notice, protocol version and full ledger', () => {
        const events = ledger();
        const out = JSON.parse(toJson([{ ledger: events, profiles: snapshot }], 0));
        expect(out.notice).toContain('SIMULATION ONLY');
        expect(out.sessions[0]).toMatchObject({ protocolVersion: PROTOCOL.version, events });
    });
    it('CSV has one row per event, quotes text and blocks formulas', () => {
        const events = new Sim()
            .assess(PEA)
            .do({ kind: 'CAUSE', cause: 'HYPOXIA', evidence: 'SUSPECTED' })
            .give('EPINEPHRINE', 2, '=HYPERLINK("x")', null).ledger;
        const lines = toCsv([{ ledger: events, profiles: null }]).split('\r\n');
        expect(lines).toHaveLength(events.length + 1);
        expect(lines.at(-1)).toContain(`"'=HYPERLINK(""x"")"`);
        expect(lines.at(-1)).toContain('UNKNOWN');
    });
});
