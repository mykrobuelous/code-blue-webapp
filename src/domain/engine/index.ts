import { normalize, type Normalized } from '../normalize';
import { PROTOCOL, getDeviceProfile, type DeviceProfile, type ProtocolProfile } from '../profiles';
import type {
    CaseState,
    ClockQuality,
    Clocks,
    Counts,
    Drug,
    MedicationAdvice,
    View,
} from '../types';
import { amioRule, epiRule, torsadesRule } from './arrestMeds';
import { causeCards } from './causes';
import { arrestDefibs, arrestEnergy, maximumEnergy } from './energy';
import { mainAction, polymorphicDefib, pulseRules, type Branch, type Main } from './pulse';

export { CAUSES } from './causes';

export interface EngineConfig {
    protocol?: ProtocolProfile;
    device?: DeviceProfile;
}

export const deriveCounts = (s: CaseState): Counts => {
    const ep = s.episode?.id ?? s.episodes.at(-1)?.id ?? null;
    const sum = (drug: Drug, only: (d: CaseState['doses'][number]) => boolean = () => true) =>
        s.doses.filter((d) => d.drug === drug && only(d)).reduce((t, d) => t + d.dose, 0);
    const defibs = s.electrical.filter((e) => e.kind === 'DEFIB');
    const epi = s.doses.filter((d) => d.drug === 'EPINEPHRINE' && d.duringArrest);
    return {
        arrestDefibEpisode: ep ? defibs.filter((e) => e.episodeId === ep).length : 0,
        arrestDefibCase: defibs.filter((e) => e.duringArrest).length,
        pulseDefibCase: defibs.filter((e) => !e.duringArrest).length,
        cardiovertCase: s.electrical.filter((e) => e.kind === 'CARDIOVERT').length,
        epiArrestDosesEpisode: ep ? epi.filter((d) => d.episodeId === ep).length : 0,
        epiArrestDosesCase: epi.length,
        epiArrestMgCase: epi.reduce((t, d) => t + d.dose, 0),
        amioArrestMgEpisode: ep
            ? sum('AMIODARONE', (d) => d.duringArrest && d.episodeId === ep)
            : 0,
        amioArrestMgCase: sum('AMIODARONE', (d) => d.duringArrest),
        // An interrupted infusion has an unknown delivered amount; the ordered amount is
        // counted so cumulative exposure is never understated.
        amioInfusionMgCase:
            sum('AMIODARONE', (d) => !d.duringArrest) +
            s.infusions
                .filter((i) => i.drug === 'AMIODARONE')
                .reduce((t, i) => t + (i.dose ?? 0), 0),
        atropineMgCase: sum('ATROPINE'),
        adenosineMgCase: sum('ADENOSINE'),
    };
};

export const deriveClocks = (
    s: CaseState,
    now: number,
    quality: ClockQuality,
    protocol: ProtocolProfile = PROTOCOL,
    epi?: MedicationAdvice
): Clocks => {
    const reliable = quality === 'MONOTONIC_OK';
    const episode = s.episode ?? s.episodes.at(-1) ?? null;
    const since = (start: number | null, end: number | null) =>
        start === null || (end === null && !reliable) ? null : Math.max(0, (end ?? now) - start);

    let rhythm: Clocks['rhythm'] = { state: 'IDLE' };
    if (s.episode) {
        if (s.cycleTimeUnknown) rhythm = { state: 'UNRELIABLE' };
        else if (s.cycleStart === null) rhythm = { state: 'NOT_STARTED' };
        else if (!reliable) rhythm = { state: 'UNRELIABLE' };
        else {
            const due = s.cycleStart + protocol.rhythmIntervalMs;
            rhythm =
                now < due
                    ? { state: 'RUNNING', remainingMs: due - now }
                    : { state: 'DUE', overdueMs: now - due };
        }
    }

    let epiClock: Clocks['epi'] = { state: 'IDLE' };
    if (s.episode && epi) {
        if (epi.ruleId === 'T04') epiClock = { state: 'UNRELIABLE' };
        else if (epi.status === 'REVIEW_REQUIRED') epiClock = { state: 'REVIEW' };
        else if (epi.status === 'WAIT')
            epiClock = { state: 'RUNNING', remainingMs: epi.waitMs ?? 0 };
        else if (epi.status === 'INELIGIBLE') epiClock = { state: 'NOT_ELIGIBLE' };
        else epiClock = { state: 'DUE', overdueMs: epi.overdueMs ?? 0 };
    }
    return {
        quality,
        codeElapsedMs: since(s.startedAt, s.endedAt),
        episodeElapsedMs: episode ? since(episode.startedAt, episode.endedAt) : null,
        rhythm,
        epi: epiClock,
    };
};

const RHYTHM_NAME = {
    VF: 'VF',
    PULSELESS_VT: 'Pulseless VT',
    POLY_VT: 'Pulseless polymorphic VT',
    ASYSTOLE: 'Asystole',
    PEA: 'PEA',
    UNCLASSIFIED: 'Unclassified arrest rhythm',
} as const;

const cprMain = (
    n: Extract<Normalized, { kind: 'ARREST' }>,
    clocks: Clocks,
    justDelivered: boolean
): Main => {
    const due = clocks.rhythm.state === 'DUE';
    const nonShockable = n.rhythm === 'PEA' || n.rhythm === 'ASYSTOLE';
    const notRecorded = clocks.rhythm.state === 'NOT_STARTED';
    return mainAction({
        interventionType: due ? 'REASSESS' : 'CPR',
        title: due ? 'CHECK RHYTHM' : 'CONTINUE CPR',
        instruction: due
            ? 'Confirm rhythm and pulse. Keep pauses short.'
            : notRecorded
              ? 'CPR now. Record when it starts to run the 2 minute clock.'
              : nonShockable
                ? 'High-quality CPR. No DEFIB.'
                : 'High-quality CPR until the next rhythm check.',
        priority: 'P2',
        reason: nonShockable
            ? `${RHYTHM_NAME[n.rhythm]}: no DEFIB. Epi as soon as possible.`
            : justDelivered
              ? 'DEFIB delivered. A new assessment is needed before another one.'
              : 'CPR cycle in progress.',
        warnings:
            n.rhythm === 'ASYSTOLE'
                ? ['Check leads and gain without prolonging the pause.']
                : n.rhythm === 'PEA'
                  ? ['Heart sounds alone do not confirm circulation.']
                  : [],
        followUp: 'Reassess rhythm and pulse after 2 minutes of CPR, or earlier if indicated.',
        sourceRuleId: due ? 'A08' : nonShockable ? (n.rhythm === 'PEA' ? 'A05' : 'A04') : 'A07',
    });
};

const arrestBranch = (
    s: CaseState,
    n: Extract<Normalized, { kind: 'ARREST' }>,
    now: number,
    quality: ClockQuality,
    protocol: ProtocolProfile,
    device: DeviceProfile
): Branch => {
    const consumed = s.assessment?.consumed ?? true;
    const defibNow = s.phase === 'ARREST_READY' && n.defibEligible && !consumed;
    const ctx = { s, n, now, quality, protocol, defibNow };

    let main: Main;
    if (defibNow) {
        const poly = n.rhythm === 'POLY_VT';
        const energy = poly ? maximumEnergy(device) : arrestEnergy(s, device);
        main = mainAction({
            interventionType: 'DEFIB',
            title: 'DEFIB',
            instruction: 'Unsynchronized delivery now, then resume CPR at once.',
            energy,
            sync: 'SYNC_OFF',
            attemptNumber: arrestDefibs(s).length + 1,
            priority: 'P2',
            reason: `${RHYTHM_NAME[n.rhythm]} confirmed.`,
            requiredConfirmations: ['SYNC OFF', 'Everyone clear'],
            warnings: [
                'Continue CPR while charging.',
                ...(energy.kind === 'JOULES' && energy.atProfileLimit
                    ? ['Highest energy in this simulation profile.']
                    : []),
            ],
            followUp: 'Resume CPR, then reassess after 2 minutes.',
            sourceRuleId: poly ? 'A03' : 'A02',
        });
    } else if (s.phase === 'ARREST_CPR') {
        main = cprMain(n, deriveClocks(s, now, quality, protocol), n.defibEligible);
    } else {
        main = mainAction({
            interventionType: 'CPR_IDENTIFY',
            title: 'CPR AND IDENTIFY',
            instruction: 'Continue CPR. Identify the rhythm and call expert help.',
            priority: 'P2',
            reason: 'The arrest rhythm is not classified, so DEFIB is not suggested.',
            followUp: 'Confirm the rhythm as soon as it is identified.',
            sourceRuleId: 'A06',
        });
    }
    return { main, meds: [epiRule(ctx), amioRule(ctx), ...torsadesRule(ctx)] };
};

const branchFor = (
    s: CaseState,
    now: number,
    quality: ClockQuality,
    protocol: ProtocolProfile,
    device: DeviceProfile
): Branch => {
    if (s.phase === 'ENDED')
        return {
            main: mainAction({
                interventionType: 'HISTORY_ONLY',
                title: 'SESSION ENDED',
                instruction: 'The record is read only.',
                priority: 'P1',
                reason: 'A clinician ended this simulation.',
                followUp: 'Start a new code when needed.',
                sourceRuleId: 'T09',
            }),
            meds: [],
        };
    if (s.phase === 'ROSC')
        return {
            main: mainAction({
                interventionType: 'POST_ARREST',
                title: 'ROSC',
                instruction: 'Arrest prompts are off. Start post-arrest care and handoff.',
                priority: 'P1',
                reason: 'ROSC was confirmed by a clinician.',
                warnings: [
                    ...(s.assessment && normalize(s.assessment.input, false).kind === 'INVALID'
                        ? ['The last assessment is inconsistent. Recheck the pulse now.']
                        : []),
                    'Follow the hospital post-arrest protocol.',
                ],
                followUp: 'If circulation is lost, record re-arrest at once.',
                sourceRuleId: 'A09',
            }),
            meds: [],
        };

    const a = s.assessment;
    if (!a)
        return {
            main: mainAction({
                interventionType: 'ASSESS',
                title: s.episode ? 'CPR AND ASSESS' : 'ASSESS',
                instruction: s.episode
                    ? 'Start CPR now. Then confirm the rhythm.'
                    : 'Check pulse and rhythm, then confirm.',
                priority: s.episode ? 'P1' : 'P0',
                reason: s.episode ? 'Re-arrest recorded.' : 'No assessment has been confirmed yet.',
                followUp: 'Confirm circulation and rhythm.',
                sourceRuleId: s.episode ? 'A01' : 'N01',
            }),
            meds: [],
        };

    const n = normalize(a.input, s.episode !== null);
    if (n.kind === 'OUT_OF_SCOPE')
        return {
            main: mainAction({
                interventionType: 'SPECIALIST_HANDOFF',
                title: 'SPECIALIST PROTOCOL',
                instruction: 'Use the pediatric, neonatal or specialist protocol.',
                priority: 'P0',
                reason: 'This app covers adults only. Adult doses must not be reused.',
                sourceRuleId: 'N00',
            }),
            meds: [],
        };
    if (n.kind === 'INVALID') {
        if (n.polySustained && !a.consumed && !s.episode)
            return {
                main: {
                    ...polymorphicDefib(
                        s,
                        device,
                        'Sustained polymorphic VT is treated whatever the pulse status.'
                    ),
                    warnings: ['Recheck the pulse now. Start CPR if there is no definite pulse.'],
                },
                meds: [],
            };
        return {
            main: mainAction({
                interventionType: 'REASSESS',
                title: 'REASSESS NOW',
                instruction: s.episode
                    ? 'Continue CPR unless a definite pulse is confirmed.'
                    : 'Check central pulse, response and breathing for up to 10 seconds.',
                priority: 'P0',
                reason: n.reason,
                warnings: [
                    'Heart sounds alone do not confirm circulation.',
                    'If unresponsive with abnormal breathing and no definite pulse, start CPR.',
                ],
                followUp: 'Confirm a new assessment.',
                sourceRuleId: n.ruleId,
            }),
            meds: [],
        };
    }
    if (n.kind === 'ARREST') return arrestBranch(s, n, now, quality, protocol, device);

    if (s.episode)
        return {
            main: mainAction({
                interventionType: 'CONFIRM_ROSC',
                title: 'CONFIRM ROSC?',
                instruction: 'A pulse was recorded during arrest. Confirm ROSC if it is definite.',
                priority: 'P1',
                reason: 'ROSC is never assumed from an assessment.',
                warnings: ['If there is no definite pulse, continue CPR and reassess.'],
                followUp: 'Confirm ROSC, or confirm a new assessment.',
                sourceRuleId: 'A09',
            }),
            meds: [],
        };
    if (s.phase === 'PULSE_REASSESS' || a.consumed)
        return {
            main: mainAction({
                interventionType: 'REASSESS',
                title: 'REASSESS',
                instruction: 'Confirm rhythm, pulse and stability now.',
                priority: 'P1',
                reason: 'Electrical treatment was delivered. A new assessment is needed.',
                warnings: ['If the pulse is lost, start CPR and confirm no pulse.'],
                followUp: 'Confirm a new assessment before any repeat.',
                sourceRuleId: 'P10',
            }),
            meds: [],
        };
    return pulseRules({ s, a: a.input, now, quality, protocol, device }, n.rhythm);
};

/** The Epi clock keeps running during an arrest even when no drug card is shown. */
const arrestEpi = (
    s: CaseState,
    now: number,
    quality: ClockQuality,
    protocol: ProtocolProfile
): MedicationAdvice | undefined =>
    s.episode
        ? epiRule({
              s,
              n: { kind: 'ARREST', rhythm: 'UNCLASSIFIED', defibEligible: false },
              now,
              quality,
              protocol,
              defibNow: false,
          })
        : undefined;

/** Pure function of case state, time and configuration (MA p.15). */
export const deriveView = (
    s: CaseState,
    now: number,
    quality: ClockQuality,
    config: EngineConfig = {}
): View => {
    const protocol = config.protocol ?? PROTOCOL;
    const device = config.device ?? getDeviceProfile(s.deviceProfileId);
    const { main, meds } = branchFor(s, now, quality, protocol, device);
    return {
        recommendation: {
            ...main,
            id: `${s.caseId}:${s.version}:${main.sourceRuleId}`,
            medications: meds,
            protocolVersion: s.profileVersion,
        },
        clocks: deriveClocks(s, now, quality, protocol, arrestEpi(s, now, quality, protocol)),
        counts: deriveCounts(s),
        causeCards: s.phase === 'ENDED' ? [] : causeCards(s),
    };
};
