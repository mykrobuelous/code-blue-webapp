import { normalize } from './normalize';
import type {
    AssessmentInput,
    CaseEvent,
    CaseState,
    CauseEvidence,
    CauseId,
    ClockQuality,
    DoseUnit,
    Drug,
    EnergySequenceChoice,
    EventBody,
    EventType,
    PlanCheck,
    RateUnit,
    Route,
    View,
} from './types';

/** A clinician request. Nothing here is recorded until the ledger accepts it. */
export type Command =
    | {
          kind: 'ASSESS';
          input: AssessmentInput;
          actualAt: number;
          cprInProgress: boolean;
          reason?: string;
      }
    | { kind: 'CPR'; actualAt: number | null }
    | {
          kind: 'ELECTRICAL';
          device: 'DEFIB' | 'CARDIOVERT';
          joules: number;
          /** Assessment that authorized this delivery; null for a late or separate record. */
          assessmentId: string | null;
          actualAt: number | null;
          cprResumed: boolean;
          /** Unsynchronized delivery because synchronization could not be achieved. */
          syncException?: boolean;
          reason?: string;
      }
    | {
          kind: 'DRUG';
          drug: Drug;
          dose: number;
          unit: DoseUnit;
          route: Route;
          indication: string;
          actualAt: number | null;
          reason?: string;
      }
    | {
          kind: 'INFUSION_START';
          drug: Drug;
          dose: number | null;
          unit: DoseUnit | null;
          rate: number | null;
          rateUnit: RateUnit | null;
          route: Route;
          indication: string;
          actualAt: number | null;
          reason?: string;
      }
    | { kind: 'INFUSION_STOP'; infusionId: string; completed: boolean; actualAt: number | null }
    | { kind: 'ROSC'; actualAt: number }
    | { kind: 'REARREST'; actualAt: number }
    | { kind: 'REARREST_REVIEW'; resumeRoutineDrugs: boolean; energy: EnergySequenceChoice }
    | { kind: 'DOSE_REVIEW'; drug: Drug; reason?: string }
    | { kind: 'CAUSE'; cause: CauseId; evidence: CauseEvidence }
    | { kind: 'NOTE'; text: string }
    | {
          kind: 'CORRECT';
          eventId: string;
          reason: string;
          change:
              | { action: 'VOID' }
              | { action: 'AMEND'; actualAt?: number | null; dose?: number; joules?: number };
      }
    | { kind: 'END'; reason: string };

export type Draft = EventBody & {
    actualAt: number | null;
    assessmentId?: string | null;
    correctionOf?: string;
    reason?: string;
    /** This event opens a new arrest episode. */
    opensEpisode?: boolean;
};

export type CommandError =
    | 'CASE_ENDED'
    | 'REASON_REQUIRED'
    | 'INVALID_VALUE'
    | 'INVALID_TIME'
    | 'STALE_ASSESSMENT'
    | 'NOT_ALLOWED_NOW'
    | 'NOT_CORRECTABLE';

export type BuildResult =
    { ok: true; drafts: Draft[] } | { ok: false; error: CommandError; message: string };

const fail = (error: CommandError, message: string): BuildResult => ({ ok: false, error, message });

/** Entry limits that catch typing errors. They are not clinical limits. */
export const ENTRY_LIMITS = { joules: 999, dose: 10_000, rate: 10_000 };

const CORRECTABLE: ReadonlySet<EventType> = new Set<EventType>([
    'ASSESS_CONFIRMED',
    'CPR_STARTED',
    'DEFIB_DELIVERED',
    'CARDIOVERT_DELIVERED',
    'DRUG_GIVEN',
    'INFUSION_STARTED',
    'INFUSION_STOPPED',
    'ROSC_CONFIRMED',
    'REARREST_CONFIRMED',
    'REARREST_REVIEWED',
    'DOSE_REVIEWED',
    'CAUSE_NOTED',
    'NOTE_ADDED',
]);
export const isCorrectable = (type: EventType) => CORRECTABLE.has(type);

const validNumber = (n: number, max: number) => Number.isFinite(n) && n > 0 && n <= max;
const cleaned = (reason?: string) => reason?.trim() || undefined;

const bolusPlan = (view: View, c: Extract<Command, { kind: 'DRUG' }>): PlanCheck => {
    const advice = view.recommendation.medications.find((m) => m.drug === c.drug);
    if (!advice) return { offPlan: true, detail: 'This drug was not on the current card.' };
    if (advice.status !== 'DUE')
        return { offPlan: true, detail: `Card status was ${advice.status}.` };
    const d = advice.dose;
    if (!d || d.kind !== 'BOLUS' || d.amount !== c.dose || d.unit !== c.unit)
        return { offPlan: true, detail: 'Actual dose differs from the suggested dose.' };
    if (!d.routes.includes(c.route))
        return { offPlan: true, detail: 'Actual route differs from the suggested route.' };
    return { offPlan: false };
};

const infusionPlan = (view: View, c: Extract<Command, { kind: 'INFUSION_START' }>): PlanCheck => {
    const advice = view.recommendation.medications.find((m) => m.drug === c.drug);
    if (advice?.status !== 'DUE' || advice.dose?.kind !== 'INFUSION')
        return { offPlan: true, detail: 'Infusion started on clinician decision.' };
    if (advice.dose.amount !== c.dose || advice.dose.unit !== c.unit)
        return { offPlan: true, detail: 'Actual dose differs from the suggested dose.' };
    return { offPlan: false };
};

/**
 * Validates a request against the current case and turns it into ledger drafts.
 * Real treatment is never refused for differing from the suggestion: it needs a reason
 * and carries a discrepancy flag (MA p.15).
 */
export const buildDrafts = (
    s: CaseState,
    view: View,
    c: Command,
    now: number,
    ledger: readonly CaseEvent[],
    voidedIds: ReadonlySet<string> = new Set()
): BuildResult => {
    if (s.phase === 'ENDED' && c.kind !== 'CORRECT')
        return fail('CASE_ENDED', 'This session has ended. Start a new code to record more.');

    const times: (number | null | undefined)[] = [
        'actualAt' in c ? c.actualAt : undefined,
        c.kind === 'CORRECT' && c.change.action === 'AMEND' ? c.change.actualAt : undefined,
    ];
    for (const t of times)
        if (typeof t === 'number') {
            if (!Number.isFinite(t) || t > now + 1000)
                return fail('INVALID_TIME', 'The actual time cannot be in the future.');
            if (t < s.startedAt)
                return fail('INVALID_TIME', 'The actual time is before this session started.');
        }

    switch (c.kind) {
        case 'ASSESS': {
            const drafts: Draft[] = [];
            const afterRosc = s.phase === 'ROSC';
            const n = normalize(c.input, s.episode !== null);
            const arrest = n.kind === 'ARREST';
            if (afterRosc && arrest)
                drafts.push({
                    type: 'REARREST_CONFIRMED',
                    payload: {},
                    actualAt: c.actualAt,
                    opensEpisode: true,
                });
            drafts.push({
                type: 'ASSESS_CONFIRMED',
                payload: { input: c.input, early: view.clocks.rhythm.state === 'RUNNING' },
                actualAt: c.actualAt,
                reason: cleaned(c.reason),
                opensEpisode: arrest && !afterRosc && s.episode === null,
            });
            if (arrest && c.cprInProgress)
                drafts.push({ type: 'CPR_STARTED', payload: {}, actualAt: c.actualAt });
            return { ok: true, drafts };
        }
        case 'CPR':
            if (!s.episode)
                return fail(
                    'NOT_ALLOWED_NOW',
                    'Confirm a no pulse assessment before recording CPR.'
                );
            return {
                ok: true,
                drafts: [{ type: 'CPR_STARTED', payload: {}, actualAt: c.actualAt }],
            };
        case 'ELECTRICAL': {
            if (!Number.isInteger(c.joules) || !validNumber(c.joules, ENTRY_LIMITS.joules))
                return fail('INVALID_VALUE', 'Enter the delivered energy in whole joules.');
            if (c.assessmentId !== null && c.assessmentId !== s.assessment?.id)
                return fail(
                    'STALE_ASSESSMENT',
                    'A newer assessment exists. Check the current action and record again.'
                );
            const rec = view.recommendation;
            const exception =
                c.device === 'DEFIB' &&
                c.syncException === true &&
                rec.interventionType === 'CARDIOVERT';
            const matches = c.assessmentId !== null && rec.interventionType === c.device;
            const energyDiffers =
                rec.energy?.kind === 'JOULES' && rec.energy.joules !== c.joules
                    ? `Suggested ${rec.energy.joules} J, delivered ${c.joules} J.`
                    : undefined;
            const plan: PlanCheck = matches
                ? { offPlan: false, detail: energyDiffers }
                : {
                      offPlan: true,
                      detail: exception
                          ? 'Unsynchronized delivery: synchronization could not be achieved.'
                          : 'This delivery was not the current suggestion.',
                  };
            const reason = cleaned(c.reason);
            if (plan.offPlan && !reason)
                return fail('REASON_REQUIRED', 'Choose a reason for this record.');
            const common = { actualAt: c.actualAt, assessmentId: c.assessmentId, reason };
            const drafts: Draft[] = [
                c.device === 'DEFIB'
                    ? {
                          type: 'DEFIB_DELIVERED',
                          payload: {
                              joules: c.joules,
                              mode: 'SYNC_OFF',
                              syncException: exception,
                              plan,
                          },
                          ...common,
                      }
                    : {
                          type: 'CARDIOVERT_DELIVERED',
                          payload: { joules: c.joules, mode: 'SYNC_ON', plan },
                          ...common,
                      },
            ];
            if (s.episode && c.cprResumed)
                drafts.push({ type: 'CPR_STARTED', payload: {}, actualAt: c.actualAt });
            return { ok: true, drafts };
        }
        case 'DRUG': {
            if (!validNumber(c.dose, ENTRY_LIMITS.dose))
                return fail('INVALID_VALUE', 'Enter the actual dose given.');
            const plan = bolusPlan(view, c);
            const reason = cleaned(c.reason);
            if (plan.offPlan && !reason)
                return fail('REASON_REQUIRED', 'Choose a reason for this record.');
            const { drug, dose, unit, route, indication } = c;
            return {
                ok: true,
                drafts: [
                    {
                        type: 'DRUG_GIVEN',
                        payload: { drug, dose, unit, route, indication, plan },
                        actualAt: c.actualAt,
                        reason,
                    },
                ],
            };
        }
        case 'INFUSION_START': {
            if (c.dose !== null && !validNumber(c.dose, ENTRY_LIMITS.dose))
                return fail('INVALID_VALUE', 'Enter the ordered amount.');
            if (c.rate !== null && !validNumber(c.rate, ENTRY_LIMITS.rate))
                return fail('INVALID_VALUE', 'Enter the infusion rate.');
            if (c.dose === null && c.rate === null)
                return fail('INVALID_VALUE', 'Enter an amount or a rate.');
            const plan = infusionPlan(view, c);
            const reason = cleaned(c.reason);
            if (plan.offPlan && !reason)
                return fail('REASON_REQUIRED', 'Choose a reason for this record.');
            const { drug, dose, unit, rate, rateUnit, route, indication } = c;
            return {
                ok: true,
                drafts: [
                    {
                        type: 'INFUSION_STARTED',
                        payload: { drug, dose, unit, rate, rateUnit, route, indication, plan },
                        actualAt: c.actualAt,
                        reason,
                    },
                ],
            };
        }
        case 'INFUSION_STOP': {
            const target = s.infusions.find((i) => i.eventId === c.infusionId);
            if (!target || target.stopped)
                return fail('NOT_ALLOWED_NOW', 'That infusion is not running.');
            return {
                ok: true,
                drafts: [
                    {
                        type: 'INFUSION_STOPPED',
                        payload: { infusionId: c.infusionId, completed: c.completed },
                        actualAt: c.actualAt,
                    },
                ],
            };
        }
        case 'ROSC':
            if (!s.episode) return fail('NOT_ALLOWED_NOW', 'There is no active arrest to end.');
            return {
                ok: true,
                drafts: [{ type: 'ROSC_CONFIRMED', payload: {}, actualAt: c.actualAt }],
            };
        case 'REARREST':
            if (s.phase !== 'ROSC')
                return fail('NOT_ALLOWED_NOW', 'Re-arrest can only follow a confirmed ROSC.');
            return {
                ok: true,
                drafts: [
                    {
                        type: 'REARREST_CONFIRMED',
                        payload: {},
                        actualAt: c.actualAt,
                        opensEpisode: true,
                    },
                ],
            };
        case 'REARREST_REVIEW':
            if (!s.episode || s.episode.review === 'NOT_NEEDED')
                return fail('NOT_ALLOWED_NOW', 'There is no re-arrest to review.');
            return {
                ok: true,
                drafts: [
                    {
                        type: 'REARREST_REVIEWED',
                        payload: { resumeRoutineDrugs: c.resumeRoutineDrugs, energy: c.energy },
                        actualAt: now,
                    },
                ],
            };
        case 'DOSE_REVIEW':
            if (!s.doses.some((d) => d.drug === c.drug && d.offPlan && !d.reviewed))
                return fail('NOT_ALLOWED_NOW', 'No dose of this drug is waiting for review.');
            return {
                ok: true,
                drafts: [
                    {
                        type: 'DOSE_REVIEWED',
                        payload: { drug: c.drug },
                        actualAt: now,
                        reason: cleaned(c.reason),
                    },
                ],
            };
        case 'CAUSE':
            return {
                ok: true,
                drafts: [
                    {
                        type: 'CAUSE_NOTED',
                        payload: { cause: c.cause, evidence: c.evidence },
                        actualAt: now,
                    },
                ],
            };
        case 'NOTE': {
            const text = c.text.trim();
            if (!text || text.length > 500)
                return fail('INVALID_VALUE', 'Enter a note of up to 500 characters.');
            return { ok: true, drafts: [{ type: 'NOTE_ADDED', payload: { text }, actualAt: now }] };
        }
        case 'CORRECT': {
            const target = ledger.find((e) => e.id === c.eventId);
            const reason = cleaned(c.reason);
            if (!target || !isCorrectable(target.type) || voidedIds.has(c.eventId))
                return fail('NOT_CORRECTABLE', 'This entry cannot be corrected.');
            if (!reason) return fail('REASON_REQUIRED', 'A correction needs a reason.');
            if (c.change.action === 'AMEND') {
                const { actualAt, dose, joules } = c.change;
                if (actualAt === undefined && dose === undefined && joules === undefined)
                    return fail('INVALID_VALUE', 'Change at least one value.');
                const electrical =
                    target.type === 'DEFIB_DELIVERED' || target.type === 'CARDIOVERT_DELIVERED';
                const drug = target.type === 'DRUG_GIVEN' || target.type === 'INFUSION_STARTED';
                if (dose !== undefined && (!drug || !validNumber(dose, ENTRY_LIMITS.dose)))
                    return fail('INVALID_VALUE', 'Enter a valid dose.');
                if (
                    joules !== undefined &&
                    (!electrical ||
                        !Number.isInteger(joules) ||
                        !validNumber(joules, ENTRY_LIMITS.joules))
                )
                    return fail('INVALID_VALUE', 'Enter a valid energy in whole joules.');
            }
            return {
                ok: true,
                drafts: [
                    {
                        type: 'CORRECTION',
                        payload: c.change,
                        actualAt: now,
                        correctionOf: c.eventId,
                        reason,
                    },
                ],
            };
        }
        case 'END': {
            const reason = cleaned(c.reason);
            if (!reason) return fail('REASON_REQUIRED', 'Choose a reason for ending the session.');
            return { ok: true, drafts: [{ type: 'END_CASE', payload: {}, actualAt: now, reason }] };
        }
    }
};

export interface SealContext {
    caseId: string;
    /** Ledger version before these events. */
    version: number;
    episodeId: string | null;
    assessmentId: string | null;
    profileVersion: string;
    now: number;
    wall: number;
    monotonicMs: number;
    runtimeId: string;
    quality: ClockQuality;
    /** Idempotency key: the first event uses it, so repeating a request is a duplicate. */
    requestId: string;
    newId: () => string;
}

/** Adds the envelope to drafts of one atomic confirmation (MA p.4). */
export const sealEvents = (drafts: Draft[], ctx: SealContext): CaseEvent[] => {
    let episodeId = ctx.episodeId;
    let assessmentId = ctx.assessmentId;
    return drafts.map((draft, i) => {
        const {
            opensEpisode,
            actualAt,
            correctionOf,
            reason,
            assessmentId: linked,
            ...body
        } = draft;
        const id = i === 0 ? ctx.requestId : `${ctx.requestId}:${i + 1}`;
        if (opensEpisode) episodeId = ctx.newId();
        if (body.type === 'ASSESS_CONFIRMED') assessmentId = id;
        return {
            ...(body as EventBody),
            id,
            caseId: ctx.caseId,
            episodeId,
            seq: ctx.version + i + 1,
            recordedAt: ctx.now,
            actualAt,
            wallAt: ctx.wall,
            monotonicMs: ctx.monotonicMs,
            runtimeId: ctx.runtimeId,
            timeCertain: ctx.quality === 'MONOTONIC_OK',
            actorId: 'SIMULATION_USER',
            assessmentId: linked === undefined ? assessmentId : linked,
            profileVersion: ctx.profileVersion,
            correctionOf: correctionOf ?? null,
            reason: reason ?? null,
        } as CaseEvent;
    });
};
