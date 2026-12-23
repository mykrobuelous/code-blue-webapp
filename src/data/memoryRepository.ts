import type { CaseEvent } from '@/domain/types';
import type { AppSettings, ProfileSnapshot, SessionRepository } from './repository';

/** Used only when the clinician chooses to go on without saving, and in tests. */
export const createMemoryRepository = (): SessionRepository => {
    const cases = new Map<string, { events: CaseEvent[]; snapshot: ProfileSnapshot }>();
    let settings: AppSettings | null = null;
    const ended = (events: CaseEvent[]) => events.some((e) => e.type === 'END_CASE');

    return {
        kind: 'MEMORY',
        loadActive: async () =>
            [...cases.values()].find((c) => !ended(c.events))?.events.slice() ?? null,
        loadLedger: async (id) => cases.get(id)?.events.slice() ?? [],
        loadSnapshot: async (id) => cases.get(id)?.snapshot ?? null,
        listSessions: async () =>
            [...cases].map(([caseId, { events }]) => ({
                caseId,
                startedAt: events[0].recordedAt,
                ended: ended(events),
                eventCount: events.length,
            })),
        append: async (previous, events, _next, snapshot) => {
            const expectedVersion = previous.length;
            const caseId = events[0].caseId;
            const current = cases.get(caseId)?.events ?? [];
            if (current.some((e) => events.some((n) => n.id === e.id))) return 'DUPLICATE';
            if (current.length !== expectedVersion) return 'CONFLICT';
            if (expectedVersion === 0 && [...cases.values()].some((c) => !ended(c.events)))
                return 'CONFLICT';
            cases.set(caseId, {
                events: [...current, ...events],
                snapshot: cases.get(caseId)?.snapshot ?? snapshot,
            });
            return 'SAVED';
        },
        loadSettings: async () => settings,
        saveSettings: async (s) => void (settings = s),
        reset: async () => cases.clear(),
    };
};
