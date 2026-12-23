import type {
    CaseEvent,
    CaseState,
    ConfirmedAssessment,
    DoseRecord,
    Drug,
    Episode,
    EventOf,
    Rhythm,
} from './types';
import { normalize } from './normalize';

/**
 * Applies corrections and clock reconciliations and returns the events that count.
 * Original ledger entries are never modified (MA p.4, p.18).
 */
export const effectiveEvents = (
    ledger: readonly CaseEvent[]
): { events: CaseEvent[]; uncertainIds: string[] } => {
    const byId = new Map<string, CaseEvent>();
    const voided = new Set<string>();
    const lost = new Set<string>();

    for (const original of [...ledger].sort((a, b) => a.seq - b.seq)) {
        if (original.type === 'CORRECTION') {
            const target = original.correctionOf ? byId.get(original.correctionOf) : undefined;
            if (!target) continue;
            if (original.payload.action === 'VOID') {
                voided.add(target.id);
                continue;
            }
            const { actualAt, dose, joules } = original.payload;
            const next = { ...target, payload: { ...target.payload } } as CaseEvent;
            if (actualAt !== undefined) {
                next.actualAt = actualAt;
                next.timeCertain = original.timeCertain;
                next.runtimeId = original.runtimeId;
                lost.delete(target.id);
            }
            if (
                dose !== undefined &&
                (next.type === 'DRUG_GIVEN' || next.type === 'INFUSION_STARTED')
            )
                next.payload.dose = dose;
            if (
                joules !== undefined &&
                (next.type === 'DEFIB_DELIVERED' || next.type === 'CARDIOVERT_DELIVERED')
            )
                next.payload.joules = joules;
            byId.set(target.id, next);
            continue;
        }

        if (original.type === 'CLOCK_RECONCILED') {
            // Times taken while the clock was unreliable are shifted if they came from the
            // same page run. Otherwise their distance to "now" is unknowable: mark unknown.
            for (const [id, ev] of byId) {
                if (ev.timeCertain || lost.has(id)) continue;
                if (ev.runtimeId === original.runtimeId) {
                    const shift = original.payload.shiftMs;
                    byId.set(id, {
                        ...ev,
                        actualAt: ev.actualAt === null ? null : ev.actualAt + shift,
                        recordedAt: ev.recordedAt + shift,
                        timeCertain: true,
                    });
                } else {
                    lost.add(id);
                    byId.set(id, { ...ev, actualAt: null });
                }
            }
        }
        byId.set(original.id, original);
    }

    const events = [...byId.values()]
        .filter((e) => !voided.has(e.id))
        .sort((a, b) => a.seq - b.seq);
    return {
        events,
        uncertainIds: events.filter((e) => !e.timeCertain || lost.has(e.id)).map((e) => e.id),
    };
};

/** Rhythms that end a tachyarrhythmia treatment sequence when confirmed. */
const NOT_TACHY_CLUE: ReadonlySet<Rhythm> = new Set<Rhythm>(['UNKNOWN', 'WIDE_UNKNOWN']);

const newEpisode = (
    id: string,
    number: number,
    startedAt: number | null,
    review: Episode['review']
): Episode => ({
    id,
    number,
    startedAt,
    endedAt: null,
    epiEligible: false,
    review,
    resumeRoutineDrugs: review === 'NOT_NEEDED',
    energyChoice: 'RESTART_SEQUENCE',
    polymorphicSeen: false,
    longQtSeen: false,
});

const applyAssessment = (s: CaseState, ev: EventOf<'ASSESS_CONFIRMED'>) => {
    const input = ev.payload.input;
    const confirmed: ConfirmedAssessment = {
        id: ev.assessmentId ?? ev.id,
        observedAt: ev.actualAt,
        recordedAt: ev.recordedAt,
        input,
        consumed: false,
    };
    s.assessment = confirmed;
    // After ROSC the specification only defines re-arrest or end of case (MA p.18).
    if (s.phase === 'ROSC') return;

    const n = normalize(input, s.episode !== null);
    if (n.kind === 'OUT_OF_SCOPE' || n.kind === 'INVALID') return;

    if (n.kind === 'ARREST') {
        if (!s.episode) {
            s.episode = newEpisode(
                ev.episodeId ?? `${ev.id}:episode`,
                s.episodes.length + 1,
                ev.actualAt,
                'NOT_NEEDED'
            );
            s.episodes.push(s.episode);
            s.tachyRhythm = null;
        }
        const ep = s.episode;
        if (defibsIn(s, ep.id) >= 2) ep.epiEligible = true;
        if (n.rhythm === 'PEA' || n.rhythm === 'ASYSTOLE') ep.epiEligible = true;
        if (n.rhythm === 'POLY_VT') ep.polymorphicSeen = true;
        if (input.qt === 'LONG') ep.longQtSeen = true;
        s.cycleStart = null;
        s.cycleTimeUnknown = false;
        s.phase = n.rhythm === 'PEA' || n.rhythm === 'ASYSTOLE' ? 'ARREST_CPR' : 'ARREST_READY';
        return;
    }

    // A pulse during an arrest episode changes nothing until ROSC is confirmed explicitly.
    if (s.episode) return;
    s.phase = 'PULSE_READY';
    if (NOT_TACHY_CLUE.has(n.rhythm)) return;
    if (n.rhythm !== s.tachyRhythm || input.newTachySequence) {
        s.tachySequence += 1;
        s.tachyRhythm = n.rhythm;
    }
};

/**
 * If the assessment that opened an arrest is later voided, treatment recorded in that
 * arrest must still count as arrest treatment. The envelope remembers the episode.
 */
const inArrest = (s: CaseState, ev: CaseEvent) => s.episode !== null || ev.episodeId !== null;

const defibsIn = (s: CaseState, episodeId: string) =>
    s.electrical.filter((e) => e.kind === 'DEFIB' && e.episodeId === episodeId).length;

const markReviewed = (doses: DoseRecord[], drug: Drug, beforeSeq: number) =>
    doses.map((d) => (d.drug === drug && d.seq < beforeSeq ? { ...d, reviewed: true } : d));

const apply = (s: CaseState, ev: CaseEvent) => {
    switch (ev.type) {
        case 'ASSESS_CONFIRMED':
            applyAssessment(s, ev);
            break;
        case 'CPR_STARTED':
            if (s.episode) {
                s.cycleStart = ev.actualAt;
                s.cycleTimeUnknown = ev.actualAt === null;
            }
            break;
        case 'DEFIB_DELIVERED':
        case 'CARDIOVERT_DELIVERED': {
            const usesCurrent = s.assessment !== null && ev.assessmentId === s.assessment.id;
            s.electrical.push({
                eventId: ev.id,
                seq: ev.seq,
                kind: ev.type === 'DEFIB_DELIVERED' ? 'DEFIB' : 'CARDIOVERT',
                joules: ev.payload.joules,
                actualAt: ev.actualAt,
                episodeId: s.episode?.id ?? ev.episodeId,
                duringArrest: inArrest(s, ev),
                tachySequence: s.tachySequence,
            });
            if (usesCurrent && s.assessment) s.assessment = { ...s.assessment, consumed: true };
            if (s.episode) {
                if (ev.type !== 'DEFIB_DELIVERED') break;
                if (usesCurrent) {
                    s.phase = 'ARREST_CPR';
                    s.cycleStart = null;
                    s.cycleTimeUnknown = false;
                }
                if (defibsIn(s, s.episode.id) >= 2) s.episode.epiEligible = true;
            } else if (usesCurrent && s.phase !== 'ROSC') {
                s.phase = 'PULSE_REASSESS';
            }
            break;
        }
        case 'DRUG_GIVEN':
            s.doses.push({
                eventId: ev.id,
                seq: ev.seq,
                drug: ev.payload.drug,
                dose: ev.payload.dose,
                unit: ev.payload.unit,
                route: ev.payload.route,
                indication: ev.payload.indication,
                actualAt: ev.actualAt,
                episodeId: s.episode?.id ?? ev.episodeId,
                duringArrest: inArrest(s, ev),
                tachySequence: s.tachySequence,
                offPlan: ev.payload.plan.offPlan,
                reviewed: false,
            });
            break;
        case 'INFUSION_STARTED':
            s.infusions.push({
                eventId: ev.id,
                seq: ev.seq,
                drug: ev.payload.drug,
                dose: ev.payload.dose,
                unit: ev.payload.unit,
                rate: ev.payload.rate,
                rateUnit: ev.payload.rateUnit,
                startedAt: ev.actualAt,
                stoppedAt: null,
                stopped: false,
                completed: false,
                duringArrest: inArrest(s, ev),
                offPlan: ev.payload.plan.offPlan,
            });
            break;
        case 'INFUSION_STOPPED':
            s.infusions = s.infusions.map((i) =>
                i.eventId === ev.payload.infusionId
                    ? {
                          ...i,
                          stopped: true,
                          stoppedAt: ev.actualAt,
                          completed: ev.payload.completed,
                      }
                    : i
            );
            break;
        case 'ROSC_CONFIRMED':
            if (!s.episode) break;
            s.episode.endedAt = ev.actualAt;
            s.episode = null;
            s.phase = 'ROSC';
            s.cycleStart = null;
            s.cycleTimeUnknown = false;
            break;
        case 'REARREST_CONFIRMED':
            if (s.phase !== 'ROSC') break;
            s.episode = newEpisode(
                ev.episodeId ?? `${ev.id}:episode`,
                s.episodes.length + 1,
                ev.actualAt,
                'PENDING'
            );
            s.episodes.push(s.episode);
            s.assessment = null;
            s.tachyRhythm = null;
            s.phase = 'ASSESS';
            break;
        case 'REARREST_REVIEWED':
            if (!s.episode || s.episode.review === 'NOT_NEEDED') break;
            s.episode.review = 'DONE';
            s.episode.resumeRoutineDrugs = ev.payload.resumeRoutineDrugs;
            s.episode.energyChoice = ev.payload.energy;
            break;
        case 'DOSE_REVIEWED':
            s.doses = markReviewed(s.doses, ev.payload.drug, ev.seq);
            break;
        case 'CAUSE_NOTED': {
            const { cause, evidence } = ev.payload;
            s.causes = s.causes.filter((c) => c.cause !== cause);
            if (evidence !== 'CLEARED') s.causes.push({ cause, evidence });
            break;
        }
        case 'CLOCK_RECONCILED':
            s.clockOffsetMs = ev.payload.offsetMs;
            break;
        case 'END_CASE':
            s.phase = 'ENDED';
            s.endedAt = ev.actualAt ?? ev.recordedAt;
            break;
        case 'START_CASE':
        case 'NOTE_ADDED':
        case 'CORRECTION':
            break;
    }
};

/** Rebuilds the whole case from its ledger. Same ledger in, same state out. */
export const replay = (ledger: readonly CaseEvent[]): CaseState => {
    const { events, uncertainIds } = effectiveEvents(ledger);
    const start = events[0];
    if (!start || start.type !== 'START_CASE')
        throw new Error('Ledger must begin with START_CASE.');

    const state: CaseState = {
        caseId: start.caseId,
        version: ledger.reduce((max, e) => Math.max(max, e.seq), 0),
        phase: 'ASSESS',
        startedAt: start.actualAt ?? start.recordedAt,
        endedAt: null,
        profileVersion: start.profileVersion,
        deviceProfileId: start.payload.deviceProfileId,
        stockProfileId: start.payload.stockProfileId,
        assessment: null,
        episodes: [],
        episode: null,
        cycleStart: null,
        cycleTimeUnknown: false,
        tachySequence: 0,
        tachyRhythm: null,
        doses: [],
        infusions: [],
        electrical: [],
        causes: [],
        clockOffsetMs: 0,
        uncertainEventIds: uncertainIds,
    };
    for (const ev of events) if (state.phase !== 'ENDED') apply(state, ev);
    return state;
};
