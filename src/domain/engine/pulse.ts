import type { DeviceProfile, ProtocolProfile } from '../profiles';
import type {
    AssessmentInput,
    CaseState,
    ClockQuality,
    MedicationAdvice,
    Recommendation,
    Rhythm,
    SafetyFlag,
    TriState,
} from '../types';
import { lastDose, needsReview } from './arrestMeds';
import { cardioversionRule, energyFor, maximumEnergy, sequenceCardioversions } from './energy';

export type Main = Omit<Recommendation, 'id' | 'medications' | 'protocolVersion'>;
export interface Branch {
    main: Main;
    meds: MedicationAdvice[];
}

interface Ctx {
    s: CaseState;
    a: AssessmentInput;
    now: number;
    quality: ClockQuality;
    protocol: ProtocolProfile;
    device: DeviceProfile;
}

export const mainAction = (
    given: Pick<
        Main,
        'interventionType' | 'title' | 'instruction' | 'priority' | 'reason' | 'sourceRuleId'
    > &
        Partial<Main>
): Main => ({
    energy: null,
    sync: null,
    attemptNumber: null,
    requiredConfirmations: [],
    contraindications: [],
    warnings: [],
    followUp: 'Reassess rhythm, pulse and perfusion.',
    ...given,
});

const FLAG_LABEL: Record<SafetyFlag, string> = {
    asthma: 'asthma or active bronchospasm',
    avBlock: 'significant AV block',
    transplant: 'heart transplant',
    centralIv: 'central IV access',
    preexcitation: 'pre-excitation',
    qtRisk: 'long QT risk',
    drugToxicity: 'suspected drug toxicity',
};

/** Splits the relevant flags into present and unknown. Unknown is never "no". */
const checkFlags = (a: AssessmentInput, keys: SafetyFlag[]) => ({
    present: keys.filter((k) => a.flags[k] === 'YES').map((k) => FLAG_LABEL[k]),
    unknown: keys.filter((k) => a.flags[k] === 'UNKNOWN').map((k) => FLAG_LABEL[k]),
});

const heldMed = (
    drug: MedicationAdvice['drug'],
    ruleId: string,
    timing: string,
    reason: string,
    extra: Partial<MedicationAdvice> = {}
): MedicationAdvice => ({
    drug,
    status: 'INELIGIBLE',
    dose: null,
    timing,
    reason,
    ruleId,
    indication: '',
    contraindications: [],
    warnings: [],
    requiredConfirmations: [],
    preparationId: null,
    ...extra,
});

const SYNC_CHECKS = ['SYNC ON', 'Sync markers confirmed on the R waves', 'Everyone clear'];

const cardiovert = (ctx: Ctx, rhythm: Rhythm, ruleId: string, reason: string): Main => {
    const delivered = sequenceCardioversions(ctx.s);
    const energy = energyFor(
        cardioversionRule(rhythm)!,
        delivered.length,
        delivered.at(-1)?.joules ?? null,
        ctx.device
    );
    const warnings = [
        'Sedate if feasible. Do not delay urgent treatment.',
        'If synchronization cannot be achieved and the patient is critical, a clinician may confirm unsynchronized delivery.',
    ];
    if (energy.kind === 'JOULES' && energy.atProfileLimit)
        warnings.unshift('Highest energy in this simulation profile. Check the device protocol.');
    return mainAction({
        interventionType: 'CARDIOVERT',
        title: 'CARDIOVERT',
        instruction: 'Synchronized delivery now.',
        energy,
        sync: 'SYNC_ON',
        attemptNumber: delivered.length + 1,
        priority: 'P2',
        reason,
        requiredConfirmations: SYNC_CHECKS,
        warnings,
        followUp: 'Reassess rhythm, pulse and stability before any repeat.',
        sourceRuleId: ruleId,
    });
};

/** D01 and D02, MA p.19. */
const adenosine = ({ s, a, now, quality, protocol }: Ctx): MedicationAdvice => {
    const dose = (amount: number) => ({
        kind: 'BOLUS' as const,
        amount,
        unit: 'mg' as const,
        routes: ['IV' as const],
    });
    const base = {
        indication: 'Stable regular SVT',
        preparationId: 'ADENOSINE' as const,
        requiredConfirmations: ['Rapid push with immediate NSS flush', 'Actual dose and time'],
    };
    const held = (
        ruleId: string,
        timing: string,
        reason: string,
        extra: Partial<MedicationAdvice> = {}
    ) => heldMed('ADENOSINE', ruleId, timing, reason, { ...base, ...extra });
    const review = (
        ruleId: string,
        timing: string,
        reason: string,
        extra: Partial<MedicationAdvice> = {}
    ) => held(ruleId, timing, reason, { status: 'REVIEW_REQUIRED', ...extra });

    const blocking = checkFlags(a, ['asthma', 'avBlock', 'preexcitation']);
    if (blocking.present.length)
        return held('D01', 'Do not give', `Blocked by ${blocking.present.join(', ')}.`, {
            contraindications: blocking.present,
        });

    const doses = s.doses.filter((d) => d.drug === 'ADENOSINE');
    if (doses.length >= 2)
        return held(
            'D02',
            'No further routine dose',
            'Two doses recorded. No automatic third dose.'
        );
    if (a.vagal === 'NOT_DONE' || a.vagal === 'UNKNOWN')
        return held(
            'D01',
            'After vagal maneuvers',
            'Record whether vagal maneuvers were unsuccessful or inappropriate.'
        );
    if (blocking.unknown.length)
        return review('D01', 'Safety check needed', `Unknown: ${blocking.unknown.join(', ')}.`);
    const doseFlags = checkFlags(a, ['centralIv', 'transplant']);
    if (doseFlags.present.length || doseFlags.unknown.length)
        return review(
            'D01',
            'Dose review needed',
            `The standard dose is not confirmed: ${[
                ...doseFlags.present,
                ...doseFlags.unknown.map((u) => `${u} unknown`),
            ].join(', ')}.`
        );

    if (doses.length === 0)
        return {
            ...held('D01', 'Now, rapid IV push', 'Vagal maneuvers did not end stable regular SVT.'),
            status: 'DUE',
            dose: dose(6),
        };

    if (needsReview(doses) || doses[0].dose !== 6)
        return review(
            'D08',
            'Review last recorded dose',
            'The first Adenosine dose was not the standard 6 mg order.',
            { needsDoseReview: needsReview(doses) }
        );
    if (doses[0].tachySequence !== s.tachySequence)
        return review(
            'D02',
            'Clinician decides',
            'Adenosine was given for an earlier tachycardia. Review before repeating.'
        );
    const last = lastDose(doses);
    if (last === 'UNKNOWN_TIME' || last === null)
        return review('T05', 'Last dose time unknown', 'The time of the first dose is unknown.');
    if (quality === 'RECONCILE')
        return review('T04', 'Clock check needed', 'Reconcile the clock before timing a repeat.');

    const age = now - (last.actualAt as number);
    if (age < protocol.adenosineMinIntervalMs)
        return held('D02', 'At least 1 min after 6 mg', 'Wait, then reassess the rhythm.', {
            status: 'WAIT',
            dose: dose(12),
            waitMs: protocol.adenosineMinIntervalMs - age,
        });
    const observedAt = s.assessment?.observedAt ?? null;
    const reassessed =
        observedAt !== null &&
        observedAt >= (last.actualAt as number) + protocol.adenosineMinIntervalMs;
    if (!reassessed)
        return review(
            'D02',
            'Reassess first',
            'Confirm that stable regular SVT persists before the 12 mg dose.'
        );
    return {
        ...held('D02', 'Now, rapid IV push', 'SVT persists at least 1 minute after 6 mg.'),
        status: 'DUE',
        dose: dose(12),
        warnings:
            age > protocol.adenosineSuggestedMaxMs
                ? ['More than 2 minutes since the first dose.']
                : [],
    };
};

const pulsedAmio = ({ s, a }: Ctx): MedicationAdvice => {
    const base = {
        indication: 'Stable monomorphic VT',
        preparationId: 'AMIO_PULSE' as const,
        requiredConfirmations: ['Clinician review of contraindications', 'Approved preparation'],
        warnings: ['Only QT risk is checked by the app. A clinician must review other risks.'],
    };
    const held = (timing: string, reason: string, extra: Partial<MedicationAdvice> = {}) =>
        heldMed('AMIODARONE', 'D06', timing, reason, { ...base, ...extra });

    const running = s.infusions.find((i) => i.drug === 'AMIODARONE' && !i.stopped);
    if (running) return held('Running', 'Amio infusion is in progress.', { status: 'GIVEN' });
    if (s.infusions.some((i) => i.drug === 'AMIODARONE'))
        return held('No automatic repeat', 'A further dose needs a new clinician order.');
    if (a.flags.qtRisk === 'YES' || a.qt === 'LONG')
        return held('Do not give', 'Long QT or QT risk is recorded.', {
            contraindications: ['Long QT risk'],
        });
    if (a.flags.qtRisk === 'UNKNOWN')
        return held('Safety check needed', 'QT risk is unknown.', { status: 'REVIEW_REQUIRED' });
    if (s.doses.some((d) => d.drug === 'AMIODARONE'))
        return held('Review prior Amio', 'Amio was already given in this case.', {
            status: 'REVIEW_REQUIRED',
        });
    return held('Over 10 min', 'Stable monomorphic VT with no recorded QT risk.', {
        status: 'DUE',
        dose: {
            kind: 'INFUSION',
            amount: 150,
            unit: 'mg',
            durationMin: 10,
            routes: ['IV'],
        },
    });
};

const epiInfusion = (s: CaseState, reason: string): MedicationAdvice => {
    const running = s.infusions.some(
        (i) => i.drug === 'EPINEPHRINE' && !i.stopped && !i.duringArrest
    );
    return heldMed(
        'EPINEPHRINE',
        'D05',
        running ? 'Running' : 'If indicated',
        running ? 'Epi infusion is in progress. Titrate to response.' : reason,
        {
            status: running ? 'GIVEN' : 'REVIEW_REQUIRED',
            indication: 'Unstable bradycardia',
            dose: {
                kind: 'INFUSION',
                amount: null,
                unit: null,
                rateMin: 2,
                rateMax: 10,
                rateUnit: 'mcg/min',
                routes: ['IV'],
            },
            preparationId: 'EPI_INFUSION',
            requiredConfirmations: ['Clinician decision', 'Approved concentration'],
            warnings: ['This infusion never counts as an arrest dose.'],
        }
    );
};

/** Bradycardia branch, MA p.10 and D03 to D05. */
const bradycardia = (ctx: Ctx): Branch => {
    const { s, a, now, quality, protocol } = ctx;
    const highGrade =
        a.bradySubtype === 'MOBITZ_II' ||
        a.bradySubtype === 'COMPLETE_BLOCK' ||
        a.bradySubtype === 'VENT_ESCAPE';
    const atropineBase = {
        indication: 'Unstable bradycardia',
        preparationId: 'ATROPINE' as const,
        requiredConfirmations: ['Actual dose, route and time given'],
    };
    const held = (
        ruleId: string,
        timing: string,
        reason: string,
        extra: Partial<MedicationAdvice> = {}
    ) => heldMed('ATROPINE', ruleId, timing, reason, { ...atropineBase, ...extra });

    if (a.stability === 'STABLE')
        return {
            main: mainAction({
                interventionType: 'MONITOR',
                title: 'OBSERVE',
                instruction: 'Monitor and treat the cause.',
                priority: 'P2',
                reason: 'Bradycardia with stable perfusion.',
                warnings: highGrade
                    ? ['High-grade block: arrange expert review and pacing capability.']
                    : [],
                sourceRuleId: 'B01',
            }),
            meds: [held('B01', 'Not indicated', 'No routine Atro while the patient is stable.')],
        };

    const main = mainAction({
        interventionType: 'PACING_ESCALATION',
        title: 'ESCALATE PACING',
        instruction: 'Call for expert help and urgent pacing capability.',
        priority: 'P2',
        reason: highGrade
            ? 'Unstable high-grade block or escape rhythm. Atro may fail.'
            : 'Unstable bradycardia. Prepare pacing in case Atro fails.',
        warnings: highGrade ? ['Do not wait for three Atro doses.'] : [],
        followUp: 'Reassess perfusion, rhythm and pulse.',
        sourceRuleId: highGrade ? 'B03' : 'B02',
    });

    const doses = s.doses.filter((d) => d.drug === 'ATROPINE');
    const total = doses.reduce((sum, d) => sum + d.dose, 0);
    const infusion = (reason: string) => epiInfusion(s, reason);

    const blockers = checkFlags(a, ['transplant', 'drugToxicity']);
    if (blockers.present.length)
        return {
            main,
            meds: [
                held('B04', 'Do not give routinely', `Recorded: ${blockers.present.join(', ')}.`, {
                    contraindications: blockers.present,
                }),
                infusion('Atro is unsuitable. Needs expert decision.'),
            ],
        };
    if (total >= protocol.atropineMaxMg)
        return {
            main,
            meds: [
                held('D04', 'Maximum reached', `${total} mg given. No further routine Atro.`),
                infusion('Atro maximum reached.'),
            ],
        };
    if (a.atropineIneffective === 'YES')
        return {
            main,
            meds: [
                held('D04', 'Ineffective', 'Atro was recorded as ineffective.'),
                infusion('Atro was ineffective.'),
            ],
        };
    if (highGrade)
        return {
            main,
            meds: [
                held('D03', 'Clinician decides', 'Atro may fail in this rhythm.', {
                    status: 'REVIEW_REQUIRED',
                }),
                infusion('Consider if indicated while pacing is arranged.'),
            ],
        };

    const review = (ruleId: string, timing: string, reason: string, needsDoseReview = false) => ({
        main,
        meds: [held(ruleId, timing, reason, { status: 'REVIEW_REQUIRED', needsDoseReview })],
    });
    if (a.bradySubtype === 'UNKNOWN' || a.bradySubtype === 'OTHER')
        return review('D03', 'Identify the rhythm', 'The bradycardia type is not confirmed.');
    if (blockers.unknown.length)
        return review('D03', 'Safety check needed', `Unknown: ${blockers.unknown.join(', ')}.`);
    if (needsReview(doses))
        return review(
            'D08',
            'Review last recorded dose',
            'An Atro dose was recorded outside the suggestion.',
            true
        );

    const dose = {
        kind: 'BOLUS' as const,
        amount: 1,
        unit: 'mg' as const,
        routes: ['IV' as const],
    };
    const last = lastDose(doses);
    if (last === null)
        return {
            main,
            meds: [
                held('D03', 'Now, IV bolus', 'Unstable bradycardia with an eligible rhythm.', {
                    status: 'DUE',
                    dose,
                }),
            ],
        };
    if (last === 'UNKNOWN_TIME')
        return review(
            'T05',
            'Last dose time unknown',
            'The time of an earlier Atro dose is unknown.'
        );
    if (quality === 'RECONCILE')
        return review('T04', 'Clock check needed', 'Reconcile the clock before timing a repeat.');
    if (total + dose.amount > protocol.atropineMaxMg)
        return review(
            'D04',
            'Clinician decides',
            `${total} mg given. A full 1 mg dose would pass the 3 mg maximum.`
        );
    const age = now - (last.actualAt as number);
    const warnings = [`Total so far: ${total} mg of ${protocol.atropineMaxMg} mg.`];
    if (age < protocol.atropineMinIntervalMs)
        return {
            main,
            meds: [
                held('D04', 'Every 3 to 5 min', 'The last Atro was less than 3 minutes ago.', {
                    status: 'WAIT',
                    dose,
                    warnings,
                    waitMs: protocol.atropineMinIntervalMs - age,
                }),
            ],
        };
    const observedAt = s.assessment?.observedAt ?? null;
    if (observedAt === null || observedAt <= (last.actualAt as number))
        return review('D04', 'Reassess first', 'Confirm ongoing compromise since the last dose.');
    return {
        main,
        meds: [
            held('D04', 'Now, IV bolus', 'Compromise persists at least 3 minutes after Atro.', {
                status: 'DUE',
                dose,
                warnings,
            }),
        ],
    };
};

/** A sustained polymorphic VT is defibrillated whatever the pulse status (MA p.10). */
export const polymorphicDefib = (s: CaseState, device: DeviceProfile, reason: string): Main =>
    mainAction({
        interventionType: 'DEFIB',
        title: 'DEFIB',
        instruction: 'Immediate unsynchronized delivery.',
        energy: maximumEnergy(device),
        sync: 'SYNC_OFF',
        attemptNumber: s.electrical.filter((e) => e.kind === 'DEFIB' && !e.duringArrest).length + 1,
        priority: 'P2',
        reason,
        requiredConfirmations: ['SYNC OFF', 'Everyone clear'],
        warnings: ['Do not delay for medication, QT or stability questions.'],
        followUp: 'Check pulse and rhythm at once. Start CPR if no pulse.',
        sourceRuleId: 'V01',
    });

const polymorphic = (ctx: Ctx): Branch => {
    const { s, a, device } = ctx;
    const amio = heldMed(
        'AMIODARONE',
        'V01',
        'No automatic order',
        a.qt === 'LONG' ? 'Avoid Amio in long QT torsades.' : 'Needs expert antiarrhythmic review.',
        { contraindications: a.qt === 'LONG' ? ['Long QT torsades'] : [] }
    );
    const sustained: TriState = a.sustained;
    const mag = (): MedicationAdvice => {
        const base = {
            indication: 'Long QT torsades with circulation',
            requiredConfirmations: [
                'Clinician review',
                'Renal function and prior dose',
                'Approved preparation',
            ],
        };
        if (a.qt === 'LONG')
            return heldMed(
                'MAGNESIUM_SULFATE',
                'D07',
                sustained === 'YES' ? 'After DEFIB' : 'Per approved protocol',
                'Reference: 1 to 2 g to suppress long QT torsades.',
                {
                    ...base,
                    status: 'REVIEW_REQUIRED',
                    dose: {
                        kind: 'INFUSION',
                        amount: 1,
                        amountMax: 2,
                        unit: 'g',
                        routes: ['IV'],
                    },
                    preparationId: 'MAGNESIUM_PULSE',
                }
            );
        return heldMed(
            'MAGNESIUM_SULFATE',
            'D07',
            a.qt === 'NORMAL' ? 'Not routine' : 'Clarify QT',
            a.qt === 'NORMAL'
                ? 'No routine MgSO4 in normal QT polymorphic VT.'
                : 'QT is unknown. No automatic QT-specific drug.',
            base
        );
    };

    if (sustained === 'YES')
        return {
            main: polymorphicDefib(s, device, 'Sustained polymorphic VT needs immediate DEFIB.'),
            meds: [mag(), amio],
        };
    if (sustained === 'UNKNOWN')
        return {
            main: mainAction({
                interventionType: 'REASSESS',
                title: 'STILL PRESENT?',
                instruction: 'If the rhythm persists now, confirm it as sustained for DEFIB.',
                priority: 'P0',
                reason: 'Polymorphic VT was selected but not confirmed as sustained.',
                followUp: 'Confirm sustained or not sustained.',
                sourceRuleId: 'V02',
            }),
            meds: [mag(), amio],
        };
    return {
        main: mainAction({
            interventionType: 'EXPERT_REVIEW',
            title: 'EXPERT HELP',
            instruction: 'Reassess the current rhythm and correct the cause.',
            priority: 'P2',
            reason: 'Recurrent polymorphic VT that is not sustained now.',
            warnings: a.qt === 'LONG' ? [] : ['Evaluate for ischemia and obtain QT context.'],
            followUp: 'If it becomes sustained, confirm it at once for DEFIB.',
            sourceRuleId: 'V03',
        }),
        meds: [mag(), amio],
    };
};

const NEEDS_STABILITY: ReadonlySet<Rhythm> = new Set<Rhythm>([
    'SVT_REGULAR',
    'MONO_VT',
    'AF',
    'AFL',
    'BRADY',
    'AV_BLOCK',
    'WIDE_UNKNOWN',
    'UNKNOWN',
]);

/** Circulation present, MA p.9 and p.10. */
export const pulseRules = (ctx: Ctx, rhythm: Rhythm): Branch => {
    const { s, a } = ctx;
    if (rhythm === 'POLY_VT') return polymorphic(ctx);

    if (rhythm === 'SINUS_TACH' || rhythm === 'ORGANIZED_OTHER')
        return {
            main: mainAction({
                interventionType: 'TREAT_CAUSE',
                title: rhythm === 'SINUS_TACH' ? 'TREAT CAUSE' : 'MONITOR',
                instruction: 'Find and treat the underlying cause. Assess perfusion.',
                priority: 'P2',
                reason:
                    rhythm === 'SINUS_TACH'
                        ? 'Sinus tachycardia is usually a response to another problem.'
                        : 'No arrhythmia treatment rule applies to this rhythm.',
                sourceRuleId: 'P01',
            }),
            meds: [],
        };

    if (NEEDS_STABILITY.has(rhythm) && a.stability === 'UNKNOWN')
        return {
            main: mainAction({
                interventionType: 'ASSESS',
                title: 'CHECK STABILITY',
                instruction: 'Is the arrhythmia compromising perfusion?',
                priority: 'P0',
                reason: 'Stability is unknown, so no treatment is suggested.',
                followUp: 'Confirm stable or unstable.',
                sourceRuleId: 'N04',
            }),
            meds: [],
        };

    const unstable = a.stability === 'UNSTABLE';
    switch (rhythm) {
        case 'SVT_REGULAR':
            if (unstable)
                return {
                    main: cardiovert(ctx, rhythm, 'P03', 'Unstable regular SVT.'),
                    meds: [
                        heldMed(
                            'ADENOSINE',
                            'P03',
                            'No automatic prompt',
                            'Electrical treatment comes first. Do not delay for Adenosine.'
                        ),
                    ],
                };
            return {
                main: mainAction({
                    interventionType: 'VAGAL',
                    title:
                        a.vagal === 'UNSUCCESSFUL' || a.vagal === 'INAPPROPRIATE'
                            ? 'MONITOR'
                            : 'VAGAL MANEUVER',
                    instruction:
                        a.vagal === 'UNSUCCESSFUL' || a.vagal === 'INAPPROPRIATE'
                            ? 'Vagal outcome recorded. See the medication card.'
                            : 'Try vagal maneuvers, then record the outcome.',
                    priority: 'P2',
                    reason: 'Stable regular SVT.',
                    followUp: 'If unstable, confirm it at once for CARDIOVERT.',
                    sourceRuleId: 'P02',
                }),
                meds: [adenosine(ctx)],
            };
        case 'MONO_VT':
            if (unstable)
                return {
                    main: cardiovert(ctx, rhythm, 'P05', 'Unstable monomorphic VT with a pulse.'),
                    meds: [
                        heldMed(
                            'AMIODARONE',
                            'P05',
                            'After electrical treatment',
                            'No arrest bolus. Refractory VT needs antiarrhythmic review.'
                        ),
                    ],
                };
            return {
                main: mainAction({
                    interventionType: 'EXPERT_REVIEW',
                    title: 'EXPERT HELP',
                    instruction: 'Monitor closely and get expert consultation.',
                    priority: 'P2',
                    reason: 'Stable monomorphic VT.',
                    followUp: 'If unstable or pulseless, confirm it at once.',
                    sourceRuleId: 'P04',
                }),
                meds: [pulsedAmio(ctx)],
            };
        case 'AF':
        case 'AFL': {
            const name = rhythm === 'AF' ? 'atrial fibrillation' : 'atrial flutter';
            if (unstable)
                return {
                    main: cardiovert(ctx, rhythm, 'P07', `Unstable ${name}.`),
                    meds: [
                        heldMed(
                            'ADENOSINE',
                            'P07',
                            'Not for this rhythm',
                            'No routine Adenosine. Do not delay CARDIOVERT.'
                        ),
                    ],
                };
            const pre = a.flags.preexcitation === 'YES';
            return {
                main: mainAction({
                    interventionType: 'EXPERT_REVIEW',
                    title: 'EXPERT HELP',
                    instruction: 'Expert rate or rhythm control. Assess anticoagulation.',
                    priority: 'P2',
                    reason: `Stable ${name}.`,
                    sourceRuleId: 'P06',
                }),
                meds: [
                    heldMed(
                        'AMIODARONE',
                        pre ? 'P08' : 'P06',
                        pre ? 'Do not give' : 'Not routine',
                        pre
                            ? 'Blocked: pre-excitation is recorded.'
                            : 'Only for selected critically ill patients, under clinician guidance.',
                        { contraindications: pre ? ['Pre-excitation'] : [] }
                    ),
                ],
            };
        }
        case 'BRADY':
        case 'AV_BLOCK':
            return bradycardia(ctx);
        default: {
            const blocked = [
                heldMed(
                    'ADENOSINE',
                    'P08',
                    'Blocked',
                    'Not for unstable, irregular or unclassified wide rhythms.',
                    { contraindications: ['Unclassified rhythm'] }
                ),
                heldMed(
                    'AMIODARONE',
                    'P08',
                    'No automatic order',
                    a.flags.preexcitation === 'YES'
                        ? 'Blocked: pre-excitation is recorded.'
                        : 'Needs expert review.',
                    {
                        contraindications:
                            a.flags.preexcitation === 'YES' ? ['Pre-excitation'] : [],
                    }
                ),
            ];
            if (!unstable && rhythm === 'WIDE_UNKNOWN' && a.regular === 'YES')
                return {
                    main: mainAction({
                        interventionType: 'EXPERT_REVIEW',
                        title: 'EXPERT HELP',
                        instruction: 'Expert assessment. Do not assume SVT.',
                        priority: 'P2',
                        reason: 'Stable regular wide rhythm of uncertain type.',
                        sourceRuleId: 'P09',
                    }),
                    meds: [
                        heldMed(
                            'ADENOSINE',
                            'P09',
                            'Clinician decides',
                            'May be considered diagnostically after explicit safety checks.',
                            { status: 'REVIEW_REQUIRED', indication: 'Diagnostic use' }
                        ),
                    ],
                };
            return {
                main: mainAction({
                    interventionType: 'EXPERT_REVIEW',
                    title: 'EXPERT HELP NOW',
                    instruction: unstable
                        ? 'Prepare electrical treatment per device protocol. Identify the rhythm.'
                        : 'Urgent expert review. Identify the rhythm.',
                    priority: 'P2',
                    reason: `The rhythm is not classified${unstable ? ' and the patient is unstable' : ''}.`,
                    warnings: ['If this is sustained polymorphic VT, confirm it now for DEFIB.'],
                    followUp: s.electrical.length
                        ? 'Reassess after any delivery.'
                        : 'Confirm the rhythm as soon as it is identified.',
                    sourceRuleId: 'P08',
                }),
                meds: blocked,
            };
        }
    }
};
