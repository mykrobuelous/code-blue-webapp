import { PROJECTIONS } from './repository';

export const DB_NAME = 'acls-code-leader';

export type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

/** Append a function to change the schema. Never edit a released migration. */
export const MIGRATIONS: Migration[] = [
    (db) => {
        const events = db.createObjectStore('events', { keyPath: 'id' });
        events.createIndex('byCase', ['caseId', 'seq'], { unique: true });
        db.createObjectStore('sessions', { keyPath: 'caseId' });
        for (const name of PROJECTIONS) db.createObjectStore(name, { keyPath: 'caseId' });
        for (const name of ['protocolProfiles', 'deviceProfiles', 'stockProfiles'])
            db.createObjectStore(name, { keyPath: 'caseId' });
        db.createObjectStore('settings', { keyPath: 'id' });
        db.createObjectStore('keys', { keyPath: 'id' });
    },
];

export const openDatabase = (
    name = DB_NAME,
    migrations: Migration[] = MIGRATIONS
): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
        const request = indexedDB.open(name, migrations.length);
        request.onupgradeneeded = (event) => {
            for (let v = event.oldVersion; v < migrations.length; v++)
                migrations[v](request.result, request.transaction!);
        };
        request.onsuccess = () => {
            // Let a newer version of the app upgrade the schema from another tab.
            request.result.onversionchange = () => request.result.close();
            resolve(request.result);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Another tab is using an older database.'));
    });

export const done = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

export const committed = (tx: IDBTransaction): Promise<void> =>
    new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted.'));
        tx.onerror = () => reject(tx.error);
    });
