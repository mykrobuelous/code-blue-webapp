import type { DeviceProfile, ProtocolProfile, StockProfile } from '@/domain/profiles';
import type { CaseEvent, CaseState } from '@/domain/types';

export interface AppSettings {
    deviceProfileId: string;
    stockProfileId: string;
    sound: boolean;
    vibration: boolean;
    keepAwake: boolean;
    largeText: boolean;
}

export interface SessionSummary {
    caseId: string;
    startedAt: number;
    ended: boolean;
    eventCount: number;
}

/** Profiles exactly as they were when the session started. */
export interface ProfileSnapshot {
    protocol: ProtocolProfile;
    device: DeviceProfile;
    stock: StockProfile;
}

export type AppendResult = 'SAVED' | 'DUPLICATE' | 'CONFLICT';

export class StorageError extends Error {}

export interface SessionRepository {
    readonly kind: 'ENCRYPTED' | 'MEMORY';
    loadActive(): Promise<CaseEvent[] | null>;
    loadLedger(caseId: string): Promise<CaseEvent[]>;
    loadSnapshot(caseId: string): Promise<ProfileSnapshot | null>;
    listSessions(): Promise<SessionSummary[]>;
    /**
     * Saves all events of one confirmation, or none of them.
     * CONFLICT means the ledger moved on, for example in another tab.
     */
    append(
        /** Ledger this confirmation was based on. Its length is the expected version. */
        previous: CaseEvent[],
        events: CaseEvent[],
        next: CaseState,
        snapshot: ProfileSnapshot
    ): Promise<AppendResult>;
    loadSettings(): Promise<Partial<AppSettings> | null>;
    saveSettings(settings: AppSettings): Promise<void>;
    reset(): Promise<void>;
}

/** Read models rebuilt from the ledger on every append. The ledger stays the only truth. */
export const projectionsOf = (s: CaseState, ledger: readonly CaseEvent[]) => ({
    episodes: s.episodes,
    assessments: ledger.filter((e) => e.type === 'ASSESS_CONFIRMED'),
    treatments: s.electrical,
    medications: { doses: s.doses, infusions: s.infusions },
    reminders: {
        cycleStart: s.cycleStart,
        cycleTimeUnknown: s.cycleTimeUnknown,
        epiEligible: s.episode?.epiEligible ?? false,
        clockOffsetMs: s.clockOffsetMs,
    },
    audit: ledger.map(({ id, seq, type, recordedAt, correctionOf, reason }) => ({
        id,
        seq,
        type,
        recordedAt,
        correctionOf,
        reason,
    })),
});
export type ProjectionName = keyof ReturnType<typeof projectionsOf>;
export const PROJECTIONS: ProjectionName[] = [
    'episodes',
    'assessments',
    'treatments',
    'medications',
    'reminders',
    'audit',
];
