import { blankAssessment } from '@/domain/normalize';
import type { AssessmentInput, Circulation, Rhythm, SafetyFlag } from '@/domain/types';

/** Unconfirmed selections. They change nothing until the clinician confirms them. */
export interface Draft {
    circulation: Circulation | null;
    option: RhythmOptionId | null;
    input: AssessmentInput;
}

const OPTIONS = {
    VF: { label: 'VF', rhythm: 'VF' },
    PULSELESS_VT: { label: 'Pulseless VT', rhythm: 'MONO_VT' },
    PEA: { label: 'PEA', rhythm: 'ORGANIZED_OTHER' },
    ASYSTOLE: { label: 'Asystole', rhythm: 'ASYSTOLE' },
    TORSADES: { label: 'Torsades', rhythm: 'POLY_VT' },
    POLY_VT: { label: 'Poly VT', rhythm: 'POLY_VT' },
    ORGANIZED: { label: 'Organized', rhythm: 'ORGANIZED_OTHER' },
    SVT: { label: 'SVT', rhythm: 'SVT_REGULAR' },
    MONO_VT: { label: 'Mono VT', rhythm: 'MONO_VT' },
    AF: { label: 'AFib', rhythm: 'AF' },
    AFL: { label: 'AFlutter', rhythm: 'AFL' },
    SINUS_TACH: { label: 'Sinus tach', rhythm: 'SINUS_TACH' },
    BRADY: { label: 'Brady', rhythm: 'BRADY' },
    AV_BLOCK: { label: 'AV block', rhythm: 'AV_BLOCK' },
    WIDE: { label: 'Wide, unsure', rhythm: 'WIDE_UNKNOWN' },
    UNKNOWN: { label: 'Unknown', rhythm: 'UNKNOWN' },
} as const satisfies Record<string, { label: string; rhythm: Rhythm }>;
export type RhythmOptionId = keyof typeof OPTIONS;

const BY_CIRCULATION: Record<Circulation, RhythmOptionId[]> = {
    ABSENT: ['VF', 'PULSELESS_VT', 'PEA', 'ASYSTOLE', 'TORSADES', 'POLY_VT', 'UNKNOWN'],
    PRESENT: [
        'SVT',
        'MONO_VT',
        'AF',
        'AFL',
        'BRADY',
        'AV_BLOCK',
        'TORSADES',
        'POLY_VT',
        'SINUS_TACH',
        'WIDE',
        'UNKNOWN',
    ],
    UNCERTAIN: ['VF', 'MONO_VT', 'ORGANIZED', 'ASYSTOLE', 'TORSADES', 'POLY_VT', 'UNKNOWN'],
};
export const rhythmOptions = (c: Circulation) =>
    BY_CIRCULATION[c].map((id) => ({ value: id, label: OPTIONS[id].label }));

export const emptyDraft = (): Draft => ({
    circulation: null,
    option: null,
    input: blankAssessment({ circulation: 'UNCERTAIN', rhythm: 'UNKNOWN' }),
});

/** Restores the selection buttons from the last confirmed assessment. */
export const draftFrom = (input: AssessmentInput): Draft => ({
    circulation: input.circulation,
    option:
        BY_CIRCULATION[input.circulation].find(
            (id) =>
                OPTIONS[id].rhythm === input.rhythm &&
                (input.rhythm !== 'POLY_VT' || (id === 'TORSADES') === (input.qt === 'LONG'))
        ) ?? null,
    input: { ...input, newTachySequence: false },
});

/** Answers about the old rhythm must not carry over to a different one. */
const clearedAnswers = {
    stability: 'UNKNOWN',
    sustained: 'UNKNOWN',
    qt: 'UNKNOWN',
    bradySubtype: 'UNKNOWN',
    vagal: 'UNKNOWN',
    regular: 'UNKNOWN',
    atropineIneffective: 'UNKNOWN',
    newTachySequence: false,
} as const;

export const selectCirculation = (d: Draft, circulation: Circulation): Draft =>
    d.circulation === circulation
        ? d
        : {
              circulation,
              option: null,
              input: {
                  ...d.input,
                  ...clearedAnswers,
                  circulation,
                  rhythm: 'UNKNOWN',
                  responsiveness: 'UNKNOWN',
                  breathing: 'UNKNOWN',
              },
          };

export const selectRhythm = (d: Draft, option: RhythmOptionId): Draft =>
    d.option === option
        ? d
        : {
              ...d,
              option,
              input: {
                  ...d.input,
                  ...clearedAnswers,
                  rhythm: OPTIONS[option].rhythm,
                  qt: option === 'TORSADES' ? 'LONG' : 'UNKNOWN',
              },
          };

export interface Questions {
    arrestCriteria: boolean;
    sustained: boolean;
    qt: boolean;
    stability: boolean;
    vagal: boolean;
    regular: boolean;
    subtype: 'BRADY' | 'AV_BLOCK' | null;
    flags: SafetyFlag[];
}

/** Only questions that can change the current branch (MA p.2, p.18). */
export const relevantQuestions = ({ circulation, option, input }: Draft): Questions => {
    const none: Questions = {
        arrestCriteria: circulation === 'UNCERTAIN',
        sustained: false,
        qt: false,
        stability: false,
        vagal: false,
        regular: false,
        subtype: null,
        flags: [],
    };
    if (!option || !circulation) return none;
    const { rhythm, stability } = input;
    if (rhythm === 'POLY_VT')
        return { ...none, sustained: circulation !== 'ABSENT', qt: option === 'POLY_VT' };
    if (circulation !== 'PRESENT') return none;

    const stable = stability === 'STABLE';
    const unstable = stability === 'UNSTABLE';
    switch (rhythm) {
        case 'SVT_REGULAR':
            return {
                ...none,
                stability: true,
                vagal: stable,
                flags: stable
                    ? ['asthma', 'avBlock', 'preexcitation', 'centralIv', 'transplant']
                    : [],
            };
        case 'MONO_VT':
            return { ...none, stability: true, flags: stable ? ['qtRisk'] : [] };
        case 'AF':
        case 'AFL':
            return { ...none, stability: true, flags: stable ? ['preexcitation'] : [] };
        case 'BRADY':
        case 'AV_BLOCK':
            return {
                ...none,
                stability: true,
                subtype: rhythm,
                flags: unstable ? ['transplant', 'drugToxicity'] : [],
            };
        case 'WIDE_UNKNOWN':
            return { ...none, stability: true, regular: true, flags: ['preexcitation'] };
        case 'UNKNOWN':
            return { ...none, stability: true };
        default:
            return none;
    }
};
