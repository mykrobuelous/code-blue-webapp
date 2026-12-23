import type { CaseEvent } from '@/domain/types';
import { createKey, open, seal, type SealedBox } from './crypto';
import { committed, done, openDatabase } from './db';
import {
    PROJECTIONS,
    StorageError,
    projectionsOf,
    type AppSettings,
    type AppendResult,
    type ProfileSnapshot,
    type SessionRepository,
    type SessionSummary,
} from './repository';

type EventRow = SealedBox & { id: string; caseId: string; seq: number };
type CaseRow = SealedBox & { caseId: string };
type SessionRow = CaseRow & { version: number; active: boolean };

const PROFILE_STORES = {
    protocolProfiles: 'protocol',
    deviceProfiles: 'device',
    stockProfiles: 'stock',
} as const;
const CASE_STORES = [
    ...PROJECTIONS,
    ...(Object.keys(PROFILE_STORES) as (keyof typeof PROFILE_STORES)[]),
];

const loadOrCreateKey = async (db: IDBDatabase): Promise<CryptoKey> => {
    const read = () => done(db.transaction('keys').objectStore('keys').get('main'));
    const existing = await read();
    if (existing) return existing.key;
    const key = await createKey();
    const tx = db.transaction('keys', 'readwrite');
    // add() fails if another tab created the key first; that key then wins.
    tx.objectStore('keys').add({ id: 'main', key });
    await committed(tx).catch(() => undefined);
    return (await read()).key;
};

const wrap = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
        return await work();
    } catch (cause) {
        throw new StorageError('Local storage failed.', { cause });
    }
};

export const createIndexedDbRepository = async (name?: string): Promise<SessionRepository> => {
    const { db, key } = await wrap(async () => {
        if (!globalThis.crypto?.subtle) throw new Error('Encryption needs HTTPS or localhost.');
        const database = await openDatabase(name);
        return { db: database, key: await loadOrCreateKey(database) };
    });

    const readCase = async <T>(store: string, caseId: string): Promise<T | null> => {
        const row = (await done(db.transaction(store).objectStore(store).get(caseId))) as
            CaseRow | undefined;
        return row ? open<T>(key, `${store}:${caseId}`, row) : null;
    };

    const readLedger = async (caseId: string): Promise<CaseEvent[]> => {
        const rows = (await done(
            db
                .transaction('events')
                .objectStore('events')
                .index('byCase')
                .getAll(IDBKeyRange.bound([caseId, 0], [caseId, Infinity]))
        )) as EventRow[];
        const events = await Promise.all(
            rows.map((r) => open<CaseEvent>(key, `events:${r.id}`, r))
        );
        if (events.some((e, i) => e.seq !== i + 1)) throw new Error('The ledger has gaps.');
        return events;
    };

    const sessionRows = async () =>
        (await done(db.transaction('sessions').objectStore('sessions').getAll())) as SessionRow[];

    return {
        kind: 'ENCRYPTED',

        loadActive: () =>
            wrap(async () => {
                const active = (await sessionRows()).find((r) => r.active);
                return active ? readLedger(active.caseId) : null;
            }),
        loadLedger: (caseId) => wrap(() => readLedger(caseId)),
        loadSnapshot: (caseId) =>
            wrap(async () => {
                const [protocol, device, stock] = await Promise.all(
                    Object.keys(PROFILE_STORES).map((s) => readCase(s, caseId))
                );
                return protocol && device && stock
                    ? ({ protocol, device, stock } as ProfileSnapshot)
                    : null;
            }),
        listSessions: () =>
            wrap(async () => {
                const rows = await sessionRows();
                const list = await Promise.all(
                    rows.map((r) => open<SessionSummary>(key, `sessions:${r.caseId}`, r))
                );
                return list.sort((a, b) => b.startedAt - a.startedAt);
            }),

        append: (previous, events, next, snapshot) =>
            wrap(async (): Promise<AppendResult> => {
                const caseId = events[0].caseId;
                const expectedVersion = previous.length;
                const ledger = [...previous, ...events];

                // Encrypt first: an IndexedDB transaction closes during other async work.
                const eventRows: EventRow[] = await Promise.all(
                    events.map(async (e) => ({
                        id: e.id,
                        caseId,
                        seq: e.seq,
                        ...(await seal(key, `events:${e.id}`, e)),
                    }))
                );
                const summary: SessionSummary = {
                    caseId,
                    startedAt: next.startedAt,
                    ended: next.phase === 'ENDED',
                    eventCount: next.version,
                };
                const session: SessionRow = {
                    caseId,
                    version: next.version,
                    active: !summary.ended,
                    ...(await seal(key, `sessions:${caseId}`, summary)),
                };
                const projected = projectionsOf(next, ledger);
                const caseRows: [string, CaseRow][] = await Promise.all([
                    ...PROJECTIONS.map(async (store): Promise<[string, CaseRow]> => [
                        store,
                        { caseId, ...(await seal(key, `${store}:${caseId}`, projected[store])) },
                    ]),
                    ...(expectedVersion === 0
                        ? Object.entries(PROFILE_STORES).map(
                              async ([store, field]): Promise<[string, CaseRow]> => [
                                  store,
                                  {
                                      caseId,
                                      ...(await seal(key, `${store}:${caseId}`, snapshot[field])),
                                  },
                              ]
                          )
                        : []),
                ]);

                const tx = db.transaction(['events', 'sessions', ...CASE_STORES], 'readwrite', {
                    durability: 'strict',
                });
                const finished = committed(tx);
                const reject = async (result: AppendResult) => {
                    tx.abort();
                    await finished.catch(() => undefined);
                    return result;
                };
                const sessions = tx.objectStore('sessions');
                const store = tx.objectStore('events');
                const [duplicate, rows] = await Promise.all([
                    done(store.count(events[0].id)),
                    done(sessions.getAll()) as Promise<SessionRow[]>,
                ]);
                if (duplicate) return reject('DUPLICATE');
                const current = rows.find((r) => r.caseId === caseId);
                if ((current?.version ?? 0) !== expectedVersion) return reject('CONFLICT');
                if (expectedVersion === 0 && rows.some((r) => r.active)) return reject('CONFLICT');

                for (const row of eventRows) store.add(row);
                sessions.put(session);
                for (const [name, row] of caseRows) tx.objectStore(name).put(row);
                await finished;
                return 'SAVED';
            }),

        loadSettings: () =>
            wrap(async () => {
                const row = (await done(
                    db.transaction('settings').objectStore('settings').get('app')
                )) as (SealedBox & { id: string }) | undefined;
                return row ? open<Partial<AppSettings>>(key, 'settings:app', row) : null;
            }),
        saveSettings: (settings) =>
            wrap(async () => {
                const box = await seal(key, 'settings:app', settings);
                const tx = db.transaction('settings', 'readwrite');
                tx.objectStore('settings').put({ id: 'app', ...box });
                await committed(tx);
            }),
        reset: () =>
            wrap(async () => {
                const names = ['events', 'sessions', ...CASE_STORES];
                const tx = db.transaction(names, 'readwrite');
                for (const n of names) tx.objectStore(n).clear();
                await committed(tx);
            }),
    };
};
