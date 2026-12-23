import { buildDrafts, sealEvents, type Command, type Draft } from '@/domain/commands';
import { deriveView } from '@/domain/engine';
import {
    DEFAULT_DEVICE_ID,
    DEFAULT_STOCK_ID,
    PROTOCOL,
    getDeviceProfile,
    getStockProfile,
} from '@/domain/profiles';
import { effectiveEvents, replay } from '@/domain/replay';
import type { CaseEvent, CaseState, ClockQuality, View } from '@/domain/types';
import { createMemoryRepository } from '@/data/memoryRepository';
import type { AppSettings, ProfileSnapshot, SessionRepository } from '@/data/repository';
import type { CaseClock } from './clock';

export const DEFAULT_SETTINGS: AppSettings = {
    deviceProfileId: DEFAULT_DEVICE_ID,
    stockProfileId: DEFAULT_STOCK_ID,
    sound: false,
    vibration: false,
    keepAwake: true,
    largeText: false,
};

export interface SessionSnapshot {
    status: 'LOADING' | 'READY' | 'STORAGE_FAILED';
    storage: 'ENCRYPTED' | 'MEMORY';
    ledger: CaseEvent[];
    /** Null before a session starts. */
    state: CaseState | null;
    clockQuality: ClockQuality;
    settings: AppSettings;
    /** Set when the last record could not be saved. */
    saveFailed: boolean;
}

export type SubmitResult =
    { ok: true; duplicate: boolean } | { ok: false; error: string; message: string };

const NOT_SAVED: SubmitResult = {
    ok: false,
    error: 'STORAGE',
    message: 'NOT RECORDED. Saving failed. Continue treatment and use the paper record.',
};

/**
 * Single owner of the active case. Events are saved first; only then does the
 * published snapshot change, so the screen never shows an unsaved record.
 */
export class SessionController {
    private snapshot: SessionSnapshot = {
        status: 'LOADING',
        storage: 'ENCRYPTED',
        ledger: [],
        state: null,
        clockQuality: 'MONOTONIC_OK',
        settings: DEFAULT_SETTINGS,
        saveFailed: false,
    };
    private listeners = new Set<() => void>();
    private queue: Promise<unknown> = Promise.resolve();
    private repo: SessionRepository | null = null;
    private readonly openRepository: () => Promise<SessionRepository>;
    readonly clock: CaseClock;
    private readonly newId: () => string;
    /** Called after each save so other tabs can reload. */
    onSaved: () => void = () => undefined;

    constructor(
        openRepository: () => Promise<SessionRepository>,
        clock: CaseClock,
        newId: () => string
    ) {
        this.openRepository = openRepository;
        this.clock = clock;
        this.newId = newId;
    }

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    getSnapshot = () => this.snapshot;
    private publish(change: Partial<SessionSnapshot>) {
        this.snapshot = { ...this.snapshot, ...change };
        this.listeners.forEach((l) => l());
    }

    /** One request at a time, in order. */
    private serial<T>(work: () => Promise<T>): Promise<T> {
        const run = this.queue.then(work, work);
        this.queue = run.catch(() => undefined);
        return run;
    }

    init = () =>
        this.serial(async () => {
            try {
                this.repo = await this.openRepository();
                await this.restore(this.repo);
            } catch {
                this.publish({ status: 'STORAGE_FAILED' });
            }
        });

    private async restore(repo: SessionRepository) {
        const [saved, ledger] = await Promise.all([repo.loadSettings(), repo.loadActive()]);
        const state = ledger ? replay(ledger) : null;
        if (state) this.clock.resume(state.clockOffsetMs);
        else this.clock.startFresh();
        this.publish({
            status: 'READY',
            storage: repo.kind,
            settings: { ...DEFAULT_SETTINGS, ...saved },
            ledger: ledger ?? [],
            state,
            clockQuality: this.clock.quality,
            saveFailed: false,
        });
    }

    /** Explicit choice after a storage failure. Nothing survives closing the page. */
    continueWithoutSaving = () =>
        this.serial(async () => {
            this.repo = createMemoryRepository();
            const { ledger, state, settings } = this.snapshot;
            if (state && state.phase !== 'ENDED')
                await this.repo.append([], ledger, state, this.profiles(state));
            else this.clock.startFresh();
            this.publish({
                status: 'READY',
                storage: 'MEMORY',
                settings,
                saveFailed: false,
                clockQuality: this.clock.quality,
            });
        });

    /** Picks up records made in another tab. */
    refresh = () =>
        this.serial(async () => {
            if (!this.repo || this.snapshot.status !== 'READY') return;
            await this.reload(this.repo).catch(() => undefined);
        });

    private async reload(repo: SessionRepository) {
        const { state } = this.snapshot;
        const ledger = state ? await repo.loadLedger(state.caseId) : await repo.loadActive();
        if (!ledger || ledger.length === 0) {
            this.publish({ ledger: [], state: null });
            return;
        }
        const next = replay(ledger);
        const clockMoved = next.clockOffsetMs !== this.clock.offsetMs;
        if (!state || clockMoved) this.clock.resume(next.clockOffsetMs);
        this.publish({ ledger, state: next, clockQuality: this.clock.quality });
    }

    view(): View | null {
        const { state, clockQuality } = this.snapshot;
        return state ? deriveView(state, this.clock.now(), clockQuality) : null;
    }

    /** Called by the screen timer and when the page becomes visible again. */
    tick = () => {
        if (this.snapshot.status !== 'READY') return;
        const active = this.snapshot.state && this.snapshot.state.phase !== 'ENDED';
        if (!active) {
            // No running case to protect: quietly follow the device clock.
            if (this.clock.check()) this.clock.startFresh();
            return;
        }
        if (this.clock.check()) this.publish({ clockQuality: this.clock.quality });
    };

    private profiles(state: CaseState): ProfileSnapshot {
        return {
            protocol: PROTOCOL,
            device: getDeviceProfile(state.deviceProfileId),
            stock: getStockProfile(state.stockProfileId),
        };
    }

    private sealWith(drafts: Draft[], requestId: string, state: CaseState | null, caseId: string) {
        return sealEvents(drafts, {
            caseId,
            version: state?.version ?? 0,
            episodeId: state?.episode?.id ?? null,
            assessmentId: state?.assessment?.id ?? null,
            profileVersion: state?.profileVersion ?? PROTOCOL.version,
            now: this.clock.now(),
            wall: this.clock.wall(),
            monotonicMs: this.clock.monotonic(),
            runtimeId: this.clock.runtimeId,
            quality: this.clock.quality,
            requestId,
            newId: this.newId,
        });
    }

    private async save(
        repo: SessionRepository,
        base: CaseEvent[],
        events: CaseEvent[]
    ): Promise<SubmitResult> {
        const ledger = [...base, ...events];
        const next = replay(ledger);
        let result;
        try {
            result = await repo.append(base, events, next, this.profiles(next));
        } catch {
            this.publish({ saveFailed: true });
            return NOT_SAVED;
        }
        if (result === 'SAVED') {
            this.publish({ ledger, state: next, saveFailed: false });
            this.onSaved();
            return { ok: true, duplicate: false };
        }
        await this.reload(repo).catch(() => undefined);
        return result === 'DUPLICATE'
            ? { ok: true, duplicate: true }
            : {
                  ok: false,
                  error: 'CONFLICT',
                  message:
                      'Not recorded. This session changed in another tab. Check and try again.',
              };
    }

    /**
     * @param requestId created when the confirmation opens, so a second tap repeats the
     * same ID and is recognized as a duplicate.
     */
    submit = (requestId: string, command: Command): Promise<SubmitResult> =>
        this.serial(async () => {
            const repo = this.repo;
            if (!repo) return NOT_SAVED;
            if (this.snapshot.ledger.some((e) => e.id === requestId))
                return { ok: true, duplicate: true };
            this.tick();

            let base = this.snapshot.ledger;
            let state = this.snapshot.state;
            let opening: CaseEvent[] = [];
            if (!state) {
                if (command.kind !== 'ASSESS')
                    return {
                        ok: false,
                        error: 'NO_SESSION',
                        message: 'Confirm an assessment to start the session.',
                    };
                // Starting and the first assessment are one confirmation, saved together.
                const { deviceProfileId, stockProfileId } = this.snapshot.settings;
                opening = this.sealWith(
                    [
                        {
                            type: 'START_CASE',
                            payload: { deviceProfileId, stockProfileId, simulation: true },
                            actualAt: command.actualAt,
                        },
                    ],
                    `${requestId}:start`,
                    null,
                    this.newId()
                );
                base = [];
                state = replay(opening);
            }

            const now = this.clock.now();
            const effective = new Set(effectiveEvents(base).events.map((e) => e.id));
            const voided = new Set(base.filter((e) => !effective.has(e.id)).map((e) => e.id));
            const view = deriveView(state, now, this.clock.quality);
            const built = buildDrafts(state, view, command, now, base, voided);
            if (!built.ok) return built;
            const events = this.sealWith(built.drafts, requestId, state, state.caseId);
            return this.save(repo, base, [...opening, ...events]);
        });

    /** Clears an ended session from the screen. History stays stored. */
    clearEnded = () => {
        if (this.snapshot.state?.phase !== 'ENDED') return;
        this.clock.startFresh();
        this.publish({ ledger: [], state: null, clockQuality: this.clock.quality });
    };

    /** Last event whose time can be trusted; reconciliation measures from here. */
    lastCertainEvent = (): CaseEvent | null =>
        effectiveEvents(this.snapshot.ledger).events.findLast(
            (e) => e.timeCertain && !this.snapshot.state?.uncertainEventIds.includes(e.id)
        ) ?? null;

    /** @param elapsedMs clinician-confirmed time since `lastCertainEvent` was recorded. */
    reconcile = (requestId: string, elapsedMs: number): Promise<SubmitResult> =>
        this.serial(async () => {
            const { state, ledger } = this.snapshot;
            const anchor = this.lastCertainEvent();
            if (!this.repo || !state || !anchor) return NOT_SAVED;
            if (!Number.isFinite(elapsedMs) || elapsedMs < 0)
                return { ok: false, error: 'INVALID_TIME', message: 'Enter minutes and seconds.' };
            const target = anchor.recordedAt + Math.round(elapsedMs);
            const shiftMs = target - this.clock.now();
            const early = effectiveEvents(ledger).events.find(
                (e) =>
                    !e.timeCertain &&
                    e.runtimeId === this.clock.runtimeId &&
                    e.recordedAt + shiftMs < anchor.recordedAt
            );
            if (early)
                return {
                    ok: false,
                    error: 'INVALID_TIME',
                    message: 'That is too short: later entries would move before earlier ones.',
                };
            const offsetMs = target - this.clock.wall();
            const [event] = this.sealWith(
                [{ type: 'CLOCK_RECONCILED', payload: { offsetMs, shiftMs }, actualAt: target }],
                requestId,
                state,
                state.caseId
            );
            const result = await this.save(this.repo, ledger, [
                { ...event, recordedAt: target, timeCertain: true },
            ]);
            if (result.ok) {
                this.clock.reconcileTo(target);
                this.publish({ clockQuality: this.clock.quality });
            }
            return result;
        });

    updateSettings = (change: Partial<AppSettings>): Promise<SubmitResult> =>
        this.serial(async () => {
            const { state, settings } = this.snapshot;
            const touchesProfiles = 'deviceProfileId' in change || 'stockProfileId' in change;
            if (touchesProfiles && state && state.phase !== 'ENDED')
                return {
                    ok: false,
                    error: 'LOCKED',
                    message: 'Profiles are locked during an active session.',
                };
            const next = { ...settings, ...change };
            try {
                await this.repo?.saveSettings(next);
            } catch {
                return {
                    ok: false,
                    error: 'STORAGE',
                    message: 'Settings could not be saved.',
                };
            }
            this.publish({ settings: next });
            return { ok: true, duplicate: false };
        });

    listSessions = () => this.repo?.listSessions() ?? Promise.resolve([]);

    exportData = async (caseIds?: string[]) => {
        const repo = this.repo;
        if (!repo) return [];
        const ids = caseIds ?? (await repo.listSessions()).map((s) => s.caseId);
        return Promise.all(
            ids.map(async (id) => ({
                ledger: await repo.loadLedger(id),
                profiles: await repo.loadSnapshot(id),
            }))
        );
    };

    resetData = (): Promise<SubmitResult> =>
        this.serial(async () => {
            const { state } = this.snapshot;
            if (state && state.phase !== 'ENDED')
                return {
                    ok: false,
                    error: 'LOCKED',
                    message: 'End the active session before deleting data.',
                };
            try {
                await this.repo?.reset();
            } catch {
                return { ok: false, error: 'STORAGE', message: 'Data could not be deleted.' };
            }
            this.clock.startFresh();
            this.publish({ ledger: [], state: null, clockQuality: this.clock.quality });
            this.onSaved();
            return { ok: true, duplicate: false };
        });
}
