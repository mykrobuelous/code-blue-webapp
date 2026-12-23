import { buildDrafts, sealEvents, type Command } from '@/domain/commands';
import { deriveView } from '@/domain/engine';
import { blankAssessment } from '@/domain/normalize';
import { PROTOCOL } from '@/domain/profiles';
import { effectiveEvents, replay } from '@/domain/replay';
import type {
    AssessmentInput,
    CaseEvent,
    ClockQuality,
    Drug,
    MedicationAdvice,
} from '@/domain/types';

type Given = Pick<AssessmentInput, 'circulation' | 'rhythm'> & Partial<AssessmentInput>;

/** Drives the real command, ledger and engine code with a fake clock. Seconds in, seconds out. */
export class Sim {
    ledger: CaseEvent[] = [];
    t = 0;
    quality: ClockQuality = 'MONOTONIC_OK';
    runtimeId = 'run-1';
    private ids = 0;

    constructor(device = 'SIM_BIPHASIC_EXAMPLE', stock = 'SIM_STOCK_EXAMPLE') {
        this.ledger = sealEvents(
            [
                {
                    type: 'START_CASE',
                    payload: { deviceProfileId: device, stockProfileId: stock, simulation: true },
                    actualAt: 0,
                },
            ],
            this.ctx(this.nextId(), null, null)
        );
    }

    nextId = () => `id-${++this.ids}`;

    private ctx(requestId: string, episodeId: string | null, assessmentId: string | null) {
        return {
            caseId: 'case-1',
            version: this.ledger.length,
            episodeId,
            assessmentId,
            profileVersion: PROTOCOL.version,
            now: this.t * 1000,
            wall: this.t * 1000,
            monotonicMs: this.t * 1000,
            runtimeId: this.runtimeId,
            quality: this.quality,
            requestId,
            newId: this.nextId,
        };
    }

    get state() {
        return replay(this.ledger);
    }
    get view() {
        return deriveView(this.state, this.t * 1000, this.quality);
    }
    get rec() {
        return this.view.recommendation;
    }
    med(drug: Drug): MedicationAdvice {
        const m = this.rec.medications.find((x) => x.drug === drug);
        if (!m) throw new Error(`No ${drug} card. Main action is ${this.rec.interventionType}.`);
        return m;
    }
    has = (drug: Drug) => this.rec.medications.some((x) => x.drug === drug);
    at(seconds: number) {
        this.t = seconds;
        return this;
    }

    try(command: Command) {
        const s = this.state;
        const voided = new Set(
            this.ledger
                .filter((e) => !effectiveEvents(this.ledger).events.some((x) => x.id === e.id))
                .map((e) => e.id)
        );
        const built = buildDrafts(s, this.view, command, this.t * 1000, this.ledger, voided);
        if (built.ok)
            this.ledger = [
                ...this.ledger,
                ...sealEvents(
                    built.drafts,
                    this.ctx(this.nextId(), s.episode?.id ?? null, s.assessment?.id ?? null)
                ),
            ];
        return built;
    }
    do(command: Command) {
        const r = this.try(command);
        if (!r.ok) throw new Error(`${r.error}: ${r.message}`);
        return this;
    }

    assess(given: Given, cprInProgress = true) {
        return this.do({
            kind: 'ASSESS',
            input: blankAssessment(given),
            actualAt: this.t * 1000,
            cprInProgress,
        });
    }
    shock(joules: number, reason?: string) {
        return this.do({
            kind: 'ELECTRICAL',
            device: 'DEFIB',
            joules,
            assessmentId: this.state.assessment!.id,
            actualAt: this.t * 1000,
            cprResumed: true,
            reason,
        });
    }
    cardiovert(joules: number) {
        return this.do({
            kind: 'ELECTRICAL',
            device: 'CARDIOVERT',
            joules,
            assessmentId: this.state.assessment!.id,
            actualAt: this.t * 1000,
            cprResumed: false,
        });
    }
    give(drug: Drug, dose: number, reason?: string, actualAt: number | null = this.t) {
        return this.do({
            kind: 'DRUG',
            drug,
            dose,
            unit: 'mg',
            route: 'IV',
            indication: 'test',
            actualAt: actualAt === null ? null : actualAt * 1000,
            reason,
        });
    }
}

export const noFlags = {
    asthma: 'NO',
    avBlock: 'NO',
    transplant: 'NO',
    centralIv: 'NO',
    preexcitation: 'NO',
    qtRisk: 'NO',
    drugToxicity: 'NO',
} as const;
export const VF: Given = { circulation: 'ABSENT', rhythm: 'VF' };
export const PVT: Given = { circulation: 'ABSENT', rhythm: 'MONO_VT' };
export const PEA: Given = { circulation: 'ABSENT', rhythm: 'ORGANIZED_OTHER' };
export const ASYSTOLE: Given = { circulation: 'ABSENT', rhythm: 'ASYSTOLE' };
export const pulse = (rhythm: Given['rhythm'], more: Partial<AssessmentInput> = {}): Given => ({
    circulation: 'PRESENT',
    rhythm,
    flags: noFlags,
    ...more,
});
