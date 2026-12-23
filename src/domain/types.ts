/**
 * Typed vocabulary of the simulation engine.
 * Page references (MA p.N) point to the v1.1 Master Algorithm addendum.
 * This folder must stay free of React, browser and storage imports.
 */

/* ---------- Clinician inputs (MA p.2) ---------- */

export type TriState = 'YES' | 'NO' | 'UNKNOWN';
export type AdultScope = 'ADULT' | 'OUT_OF_SCOPE';
export type Circulation = 'PRESENT' | 'ABSENT' | 'UNCERTAIN';
export type Responsiveness = 'RESPONSIVE' | 'UNRESPONSIVE' | 'UNKNOWN';
export type Breathing = 'NORMAL' | 'ABNORMAL' | 'UNKNOWN';
export type Stability = 'STABLE' | 'UNSTABLE' | 'UNKNOWN';
export type QtStatus = 'LONG' | 'NORMAL' | 'UNKNOWN';

export type Rhythm =
    | 'VF'
    | 'MONO_VT'
    | 'POLY_VT'
    | 'ASYSTOLE'
    | 'ORGANIZED_OTHER'
    | 'SVT_REGULAR'
    | 'AF'
    | 'AFL'
    | 'SINUS_TACH'
    | 'BRADY'
    | 'AV_BLOCK'
    | 'WIDE_UNKNOWN'
    | 'UNKNOWN';

export type BradySubtype =
    | 'SINUS'
    | 'JUNCTIONAL'
    | 'AF_SLOW'
    | 'MOBITZ_I'
    | 'MOBITZ_II'
    | 'COMPLETE_BLOCK'
    | 'VENT_ESCAPE'
    | 'OTHER'
    | 'UNKNOWN';

export type VagalOutcome = 'NOT_DONE' | 'UNSUCCESSFUL' | 'INAPPROPRIATE' | 'UNKNOWN';

/** Every flag is tri-state: unknown is never treated as "no". */
export interface SafetyFlags {
    asthma: TriState;
    avBlock: TriState;
    transplant: TriState;
    centralIv: TriState;
    preexcitation: TriState;
    qtRisk: TriState;
    drugToxicity: TriState;
}
export type SafetyFlag = keyof SafetyFlags;

export interface AssessmentInput {
    scope: AdultScope;
    circulation: Circulation;
    responsiveness: Responsiveness;
    breathing: Breathing;
    rhythm: Rhythm;
    stability: Stability;
    qt: QtStatus;
    sustained: TriState;
    bradySubtype: BradySubtype;
    vagal: VagalOutcome;
    /** Only meaningful for WIDE_UNKNOWN. */
    regular: TriState;
    atropineIneffective: TriState;
    flags: SafetyFlags;
    /** Clinician confirms the earlier tachyarrhythmia resolved before this one. */
    newTachySequence: boolean;
}

/* ---------- Event ledger (MA p.4) ---------- */

export type Drug =
    | 'EPINEPHRINE'
    | 'AMIODARONE'
    | 'ATROPINE'
    | 'ADENOSINE'
    | 'MAGNESIUM_SULFATE'
    | 'CALCIUM_GLUCONATE'
    | 'SODIUM_BICARBONATE';

export type DoseUnit = 'mg' | 'g' | 'mEq';
export type RateUnit = 'mcg/min' | 'mg/min';
export type Route = 'IV' | 'IO';
export type SyncMode = 'SYNC_ON' | 'SYNC_OFF';

export type CauseId =
    | 'HYPOVOLEMIA'
    | 'HYPOXIA'
    | 'HYDROGEN_ION'
    | 'POTASSIUM'
    | 'HYPOTHERMIA'
    | 'TENSION_PNEUMOTHORAX'
    | 'TAMPONADE'
    | 'TOXINS'
    | 'PULMONARY_THROMBOSIS'
    | 'CORONARY_THROMBOSIS';

export type CauseEvidence = 'SUSPECTED' | 'CONFIRMED' | 'CLEARED';
export type EnergySequenceChoice = 'CONTINUE_AT_LAST' | 'RESTART_SEQUENCE';

/** Set when a record did not match the recommendation shown at that moment. */
export interface PlanCheck {
    offPlan: boolean;
    detail?: string;
}

export type EventBody =
    | {
          type: 'START_CASE';
          payload: { deviceProfileId: string; stockProfileId: string; simulation: true };
      }
    | { type: 'ASSESS_CONFIRMED'; payload: { input: AssessmentInput; early: boolean } }
    | { type: 'CPR_STARTED'; payload: Record<string, never> }
    | {
          type: 'DEFIB_DELIVERED';
          payload: { joules: number; mode: 'SYNC_OFF'; syncException: boolean; plan: PlanCheck };
      }
    | {
          type: 'CARDIOVERT_DELIVERED';
          payload: { joules: number; mode: 'SYNC_ON'; plan: PlanCheck };
      }
    | {
          type: 'DRUG_GIVEN';
          payload: {
              drug: Drug;
              dose: number;
              unit: DoseUnit;
              route: Route;
              indication: string;
              plan: PlanCheck;
          };
      }
    | {
          type: 'INFUSION_STARTED';
          payload: {
              drug: Drug;
              /** Total ordered amount, or null for a titrated infusion. */
              dose: number | null;
              unit: DoseUnit | null;
              rate: number | null;
              rateUnit: RateUnit | null;
              route: Route;
              indication: string;
              plan: PlanCheck;
          };
      }
    | { type: 'INFUSION_STOPPED'; payload: { infusionId: string; completed: boolean } }
    | { type: 'ROSC_CONFIRMED'; payload: Record<string, never> }
    | { type: 'REARREST_CONFIRMED'; payload: Record<string, never> }
    | {
          type: 'REARREST_REVIEWED';
          payload: { resumeRoutineDrugs: boolean; energy: EnergySequenceChoice };
      }
    | { type: 'DOSE_REVIEWED'; payload: { drug: Drug } }
    | { type: 'CAUSE_NOTED'; payload: { cause: CauseId; evidence: CauseEvidence } }
    | { type: 'NOTE_ADDED'; payload: { text: string } }
    | {
          type: 'CORRECTION';
          payload:
              | { action: 'VOID' }
              | {
                    action: 'AMEND';
                    /** undefined keeps the value, null marks it unknown. */
                    actualAt?: number | null;
                    dose?: number;
                    joules?: number;
                };
      }
    | { type: 'CLOCK_RECONCILED'; payload: { offsetMs: number; shiftMs: number } }
    | { type: 'END_CASE'; payload: Record<string, never> };

export type EventType = EventBody['type'];

export interface EventEnvelope {
    id: string;
    caseId: string;
    episodeId: string | null;
    /** 1-based position in the case ledger; the optimistic version of the case. */
    seq: number;
    recordedAt: number;
    /** When it really happened. null means the clinician does not know. */
    actualAt: number | null;
    /** Raw device time, kept for audit only. */
    wallAt: number;
    monotonicMs: number;
    runtimeId: string;
    /** False when recorded while the clock needed reconciliation. */
    timeCertain: boolean;
    actorId: string;
    assessmentId: string | null;
    profileVersion: string;
    correctionOf: string | null;
    reason: string | null;
}

export type CaseEvent = EventEnvelope & EventBody;
export type EventOf<T extends EventType> = Extract<CaseEvent, { type: T }>;

/* ---------- Derived state (MA p.4 and p.18) ---------- */

export type Phase =
    'ASSESS' | 'ARREST_READY' | 'ARREST_CPR' | 'PULSE_READY' | 'PULSE_REASSESS' | 'ROSC' | 'ENDED';

export type ClockQuality = 'MONOTONIC_OK' | 'RECONCILE';

export interface ConfirmedAssessment {
    id: string;
    observedAt: number | null;
    recordedAt: number;
    input: AssessmentInput;
    /** Electrical authorization already used by a delivery. */
    consumed: boolean;
}

export interface DoseRecord {
    eventId: string;
    seq: number;
    drug: Drug;
    dose: number;
    unit: DoseUnit;
    route: Route;
    actualAt: number | null;
    indication: string;
    episodeId: string | null;
    /** Given while an arrest episode was active. */
    duringArrest: boolean;
    tachySequence: number;
    offPlan: boolean;
    reviewed: boolean;
}

export interface InfusionRecord {
    eventId: string;
    seq: number;
    drug: Drug;
    dose: number | null;
    unit: DoseUnit | null;
    rate: number | null;
    rateUnit: RateUnit | null;
    startedAt: number | null;
    stoppedAt: number | null;
    stopped: boolean;
    completed: boolean;
    duringArrest: boolean;
    offPlan: boolean;
}

export interface ElectricalRecord {
    eventId: string;
    seq: number;
    kind: 'DEFIB' | 'CARDIOVERT';
    joules: number;
    actualAt: number | null;
    episodeId: string | null;
    duringArrest: boolean;
    tachySequence: number;
}

export interface Episode {
    id: string;
    number: number;
    startedAt: number | null;
    endedAt: number | null;
    epiEligible: boolean;
    /** Null for a first arrest; otherwise the clinician review of prior exposure. */
    review: 'NOT_NEEDED' | 'PENDING' | 'DONE';
    resumeRoutineDrugs: boolean;
    energyChoice: EnergySequenceChoice;
    polymorphicSeen: boolean;
    longQtSeen: boolean;
}

export interface NotedCause {
    cause: CauseId;
    evidence: Exclude<CauseEvidence, 'CLEARED'>;
}

export interface CaseState {
    caseId: string;
    version: number;
    phase: Phase;
    startedAt: number;
    endedAt: number | null;
    profileVersion: string;
    deviceProfileId: string;
    stockProfileId: string;
    assessment: ConfirmedAssessment | null;
    episodes: Episode[];
    /** The active arrest episode, or null outside arrest. */
    episode: Episode | null;
    cycleStart: number | null;
    cycleTimeUnknown: boolean;
    tachySequence: number;
    tachyRhythm: Rhythm | null;
    doses: DoseRecord[];
    infusions: InfusionRecord[];
    electrical: ElectricalRecord[];
    causes: NotedCause[];
    /** Offset to add to device time, from the last reconciliation. */
    clockOffsetMs: number;
    /** Events whose chronology could not be reconstructed. */
    uncertainEventIds: string[];
}

/* ---------- Engine output ---------- */

export type InterventionType =
    | 'ASSESS'
    | 'REASSESS'
    | 'SPECIALIST_HANDOFF'
    | 'DEFIB'
    | 'CARDIOVERT'
    | 'CPR'
    | 'CPR_IDENTIFY'
    | 'CONFIRM_ROSC'
    | 'VAGAL'
    | 'MONITOR'
    | 'TREAT_CAUSE'
    | 'EXPERT_REVIEW'
    | 'PACING_ESCALATION'
    | 'POST_ARREST'
    | 'HISTORY_ONLY';

export type Priority = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';

/** MA p.7 status values. */
export type MedStatus = 'INELIGIBLE' | 'AFTER_DEFIB' | 'DUE' | 'WAIT' | 'GIVEN' | 'REVIEW_REQUIRED';

export type EnergyAdvice =
    | { kind: 'JOULES'; joules: number; simulationOnly: true; atProfileLimit: boolean }
    | { kind: 'MAXIMUM_DEVICE_SETTING' }
    | { kind: 'DEVICE_PROTOCOL_REQUIRED' }
    | { kind: 'CLINICIAN_REVIEW'; lastDelivered: number };

export interface DoseAdvice {
    kind: 'BOLUS' | 'INFUSION';
    /** Numeric source of truth. Display strings are never parsed. */
    amount: number | null;
    amountMax?: number;
    unit: DoseUnit | null;
    rateMin?: number;
    rateMax?: number;
    rateUnit?: RateUnit;
    durationMin?: number;
    routes: Route[];
}

export interface MedicationAdvice {
    drug: Drug;
    status: MedStatus;
    dose: DoseAdvice | null;
    timing: string;
    reason: string;
    ruleId: string;
    indication: string;
    waitMs?: number;
    overdueMs?: number;
    contraindications: string[];
    warnings: string[];
    requiredConfirmations: string[];
    /** Key into the preparation library. */
    preparationId: PreparationId | null;
    /** True when the clinician must review an unusual prior dose first. */
    needsDoseReview?: boolean;
}

export type PreparationId =
    | 'EPI_ARREST'
    | 'EPI_INFUSION'
    | 'AMIO_ARREST'
    | 'AMIO_PULSE'
    | 'ATROPINE'
    | 'ADENOSINE'
    | 'MAGNESIUM_PULSE'
    | 'MAGNESIUM_ARREST'
    | 'CALCIUM_HYPERK'
    | 'CALCIUM_ARREST'
    | 'BICARB_HYPERK_ARREST';

export interface Recommendation {
    id: string;
    interventionType: InterventionType;
    title: string;
    instruction: string;
    energy: EnergyAdvice | null;
    sync: SyncMode | null;
    /** Number of the delivery this would be, for display ("DEFIB #3"). */
    attemptNumber: number | null;
    medications: MedicationAdvice[];
    priority: Priority;
    reason: string;
    requiredConfirmations: string[];
    contraindications: string[];
    warnings: string[];
    followUp: string;
    sourceRuleId: string;
    protocolVersion: string;
}

export interface CauseCard {
    id: string;
    title: string;
    guidance: string;
    status: 'REFERENCE' | 'DISABLED_PENDING_APPROVAL';
    ruleId: string;
}

export interface Clocks {
    quality: ClockQuality;
    codeElapsedMs: number | null;
    episodeElapsedMs: number | null;
    rhythm:
        | { state: 'IDLE' }
        | { state: 'NOT_STARTED' }
        | { state: 'RUNNING'; remainingMs: number }
        | { state: 'DUE'; overdueMs: number }
        | { state: 'UNRELIABLE' };
    epi:
        | { state: 'IDLE' }
        | { state: 'NOT_ELIGIBLE' }
        | { state: 'RUNNING'; remainingMs: number }
        | { state: 'DUE'; overdueMs: number }
        | { state: 'REVIEW' }
        | { state: 'UNRELIABLE' };
}

export interface Counts {
    arrestDefibEpisode: number;
    arrestDefibCase: number;
    pulseDefibCase: number;
    cardiovertCase: number;
    epiArrestDosesEpisode: number;
    epiArrestDosesCase: number;
    epiArrestMgCase: number;
    amioArrestMgEpisode: number;
    amioArrestMgCase: number;
    amioInfusionMgCase: number;
    atropineMgCase: number;
    adenosineMgCase: number;
}

export interface View {
    recommendation: Recommendation;
    clocks: Clocks;
    counts: Counts;
    causeCards: CauseCard[];
}
