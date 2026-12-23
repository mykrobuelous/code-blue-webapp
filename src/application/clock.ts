import type { ClockQuality } from '@/domain/types';

export interface TimeSource {
    wall(): number;
    monotonic(): number;
}
export const browserTime: TimeSource = {
    wall: () => Date.now(),
    monotonic: () => performance.now(),
};

/** Small key-value store that survives a reload but not a closed tab. */
export interface ContinuityStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

const KEY = 'acls-clock-continuity';
/** Device time and app timer may differ this much before the clock is distrusted. */
export const DRIFT_LIMIT_MS = 2_000;
/** Longest unobserved gap across a reload that is still accepted as continuous. */
export const RELOAD_LIMIT_MS = 15_000;

/**
 * Case time that follows the monotonic timer while the page runs. Browsers do not expose
 * a boot ID, so any longer gap (closed tab, crash, reboot) needs reconciliation.
 */
export class CaseClock {
    quality: ClockQuality = 'MONOTONIC_OK';
    private anchorWall: number;
    private anchorMono: number;
    private offset = 0;
    readonly runtimeId: string;
    private readonly time: TimeSource;
    private readonly store: ContinuityStore | null;

    constructor(runtimeId: string, time: TimeSource, store: ContinuityStore | null) {
        this.runtimeId = runtimeId;
        this.time = time;
        this.store = store;
        this.anchorWall = time.wall();
        this.anchorMono = time.monotonic();
    }

    now(): number {
        return this.anchorWall + this.offset + (this.time.monotonic() - this.anchorMono);
    }
    /** Case time according to the device clock, shown when the two disagree. */
    deviceNow = () => this.time.wall() + this.offset;
    wall = () => this.time.wall();
    monotonic = () => this.time.monotonic();
    get offsetMs() {
        return this.offset;
    }

    /** Fresh case: no earlier timing to protect. */
    startFresh() {
        this.anchorWall = this.time.wall();
        this.anchorMono = this.time.monotonic();
        this.offset = 0;
        this.quality = 'MONOTONIC_OK';
        this.remember();
    }

    /** Restored case: trusted only after a short reload in the same tab. */
    resume(offsetMs: number) {
        this.startFreshAnchors(offsetMs);
        let previous: { wall: number; ok: boolean } | null = null;
        try {
            previous = JSON.parse(this.store?.getItem(KEY) ?? 'null');
        } catch {
            previous = null;
        }
        const gap = previous ? this.time.wall() - previous.wall : NaN;
        this.quality =
            previous?.ok === true && gap >= 0 && gap <= RELOAD_LIMIT_MS
                ? 'MONOTONIC_OK'
                : 'RECONCILE';
        this.remember();
    }

    /** Compares both clocks. Returns true when the quality just changed. */
    check(): boolean {
        const before = this.quality;
        const expected = this.anchorWall + (this.time.monotonic() - this.anchorMono);
        if (Math.abs(this.time.wall() - expected) > DRIFT_LIMIT_MS) this.quality = 'RECONCILE';
        this.remember();
        return this.quality !== before;
    }

    /** Sets case time to a value the clinician confirmed. */
    reconcileTo(caseNow: number) {
        this.startFreshAnchors(caseNow - this.time.wall());
        this.quality = 'MONOTONIC_OK';
        this.remember();
    }

    private startFreshAnchors(offsetMs: number) {
        this.anchorWall = this.time.wall();
        this.anchorMono = this.time.monotonic();
        this.offset = offsetMs;
    }

    private remember() {
        try {
            this.store?.setItem(
                KEY,
                JSON.stringify({ wall: this.time.wall(), ok: this.quality === 'MONOTONIC_OK' })
            );
        } catch {
            // Without continuity data the next load asks for reconciliation, which is safe.
        }
    }
}
