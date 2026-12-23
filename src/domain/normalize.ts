import type { AssessmentInput, Rhythm, SafetyFlags } from './types';

export const UNKNOWN_FLAGS: SafetyFlags = {
    asthma: 'UNKNOWN',
    avBlock: 'UNKNOWN',
    transplant: 'UNKNOWN',
    centralIv: 'UNKNOWN',
    preexcitation: 'UNKNOWN',
    qtRisk: 'UNKNOWN',
    drugToxicity: 'UNKNOWN',
};

/** Everything starts unknown. The clinician supplies circulation and rhythm. */
export const blankAssessment = (
    given: Pick<AssessmentInput, 'circulation' | 'rhythm'> & Partial<AssessmentInput>
): AssessmentInput => ({
    scope: 'ADULT',
    responsiveness: 'UNKNOWN',
    breathing: 'UNKNOWN',
    stability: 'UNKNOWN',
    qt: 'UNKNOWN',
    sustained: 'UNKNOWN',
    bradySubtype: 'UNKNOWN',
    vagal: 'UNKNOWN',
    regular: 'UNKNOWN',
    atropineIneffective: 'UNKNOWN',
    newTachySequence: false,
    ...given,
    flags: { ...UNKNOWN_FLAGS, ...given.flags },
});

export type ArrestRhythm = 'VF' | 'PULSELESS_VT' | 'POLY_VT' | 'ASYSTOLE' | 'PEA' | 'UNCLASSIFIED';

export type Normalized =
    | { kind: 'OUT_OF_SCOPE' }
    | { kind: 'INVALID'; ruleId: string; reason: string; polySustained: boolean }
    | { kind: 'ARREST'; rhythm: ArrestRhythm; defibEligible: boolean }
    | { kind: 'PULSE'; rhythm: Rhythm };

/** Organized rhythms that become PEA when circulation is absent (MA p.2). */
const ORGANIZED: ReadonlySet<Rhythm> = new Set<Rhythm>([
    'ORGANIZED_OTHER',
    'SVT_REGULAR',
    'AF',
    'AFL',
    'SINUS_TACH',
    'BRADY',
    'AV_BLOCK',
]);

const arrestRhythm = (a: AssessmentInput): Normalized => {
    if (a.rhythm === 'VF') return { kind: 'ARREST', rhythm: 'VF', defibEligible: true };
    if (a.rhythm === 'MONO_VT')
        return { kind: 'ARREST', rhythm: 'PULSELESS_VT', defibEligible: true };
    if (a.rhythm === 'POLY_VT')
        // MA p.18: a currently observed polymorphic VT needs no extra form first.
        return { kind: 'ARREST', rhythm: 'POLY_VT', defibEligible: a.sustained !== 'NO' };
    if (a.rhythm === 'ASYSTOLE')
        return { kind: 'ARREST', rhythm: 'ASYSTOLE', defibEligible: false };
    if (ORGANIZED.has(a.rhythm)) return { kind: 'ARREST', rhythm: 'PEA', defibEligible: false };
    // WIDE_UNKNOWN may be ventricular, so it is not silently called PEA.
    return { kind: 'ARREST', rhythm: 'UNCLASSIFIED', defibEligible: false };
};

/**
 * @param arrestContext true while an arrest episode is active. MA p.3: "No definite
 * circulation in an arrest context" is arrest, so an uncertain pulse does not exit it.
 */
export const normalize = (a: AssessmentInput, arrestContext: boolean): Normalized => {
    if (a.scope !== 'ADULT') return { kind: 'OUT_OF_SCOPE' };

    if (a.circulation === 'ABSENT') return arrestRhythm(a);

    if (a.circulation === 'UNCERTAIN') {
        const arrestCriteria = a.responsiveness === 'UNRESPONSIVE' && a.breathing === 'ABNORMAL';
        if (arrestContext || arrestCriteria) return arrestRhythm(a);
        return {
            kind: 'INVALID',
            ruleId: 'N03',
            reason: 'Pulse is uncertain and arrest criteria are not confirmed.',
            polySustained: a.rhythm === 'POLY_VT' && a.sustained === 'YES',
        };
    }

    if (a.rhythm === 'VF' || a.rhythm === 'ASYSTOLE')
        return {
            kind: 'INVALID',
            ruleId: 'N02',
            reason: `${a.rhythm === 'VF' ? 'VF' : 'Asystole'} is not consistent with a pulse. Check the patient, leads and pulse now.`,
            polySustained: false,
        };

    return { kind: 'PULSE', rhythm: a.rhythm };
};
