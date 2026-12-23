import { normalize } from '../normalize';
import type { CaseState, CauseCard, CauseId } from '../types';

export interface CauseInfo {
    id: CauseId;
    group: 'H' | 'T';
    name: string;
}

/** 5 Hs and 5 Ts, MA p.11. */
export const CAUSES: CauseInfo[] = [
    { id: 'HYPOVOLEMIA', group: 'H', name: 'Hypovolemia' },
    { id: 'HYPOXIA', group: 'H', name: 'Hypoxia' },
    { id: 'HYDROGEN_ION', group: 'H', name: 'Hydrogen ion excess' },
    { id: 'POTASSIUM', group: 'H', name: 'Potassium disturbance' },
    { id: 'HYPOTHERMIA', group: 'H', name: 'Hypothermia' },
    { id: 'TENSION_PNEUMOTHORAX', group: 'T', name: 'Tension pneumothorax' },
    { id: 'TAMPONADE', group: 'T', name: 'Cardiac tamponade' },
    { id: 'TOXINS', group: 'T', name: 'Toxins' },
    { id: 'PULMONARY_THROMBOSIS', group: 'T', name: 'Pulmonary thrombosis' },
    { id: 'CORONARY_THROMBOSIS', group: 'T', name: 'Coronary thrombosis' },
];

const COMPATIBILITY =
    'Never mix calcium and Bicarb in the same syringe or in an unflushed IV line.';

/** Shown only for causes a clinician selected. Never derived from rhythm or time. */
export const causeCards = (s: CaseState): CauseCard[] => {
    const inArrest =
        s.episode !== null ||
        (s.assessment !== null && normalize(s.assessment.input, false).kind === 'ARREST');
    return s.causes.flatMap(({ cause }): CauseCard[] => {
        const name = CAUSES.find((c) => c.id === cause)!.name;
        if (cause === 'POTASSIUM')
            return inArrest
                ? [
                      {
                          id: 'HYPERK_ARREST_CALCIUM',
                          title: 'Suspected hyperkalemic arrest: calcium',
                          guidance:
                              'CalGluc arrest order is disabled until pharmacy and the committee approve it. AHA effectiveness is uncertain. UK arrest guidance prefers calcium chloride.',
                          status: 'DISABLED_PENDING_APPROVAL',
                          ruleId: 'S02',
                      },
                      {
                          id: 'HYPERK_ARREST_BICARB',
                          title: 'Suspected hyperkalemic arrest: Bicarb',
                          guidance: `UK reference example: 50 mEq IV, per approved protocol only. ${COMPATIBILITY}`,
                          status: 'REFERENCE',
                          ruleId: 'S02',
                      },
                  ]
                : [
                      {
                          id: 'HYPERK_CIRCULATION',
                          title: 'Hyperkalemia with ECG toxicity',
                          guidance: `UK emergency example: CalGluc 10%, 30 mL containing 3 g, when the product permits. Rate and dilution need approval. Potassium-lowering therapy is still needed. ${COMPATIBILITY}`,
                          status: 'REFERENCE',
                          ruleId: 'S01',
                      },
                      {
                          id: 'HYPOCALCEMIA',
                          title: 'Severe symptomatic hypocalcemia',
                          guidance:
                              'Separate CalGluc regimen. Distinguish 1 to 2 g here from 3 g for hyperkalemia. Confirm product and monitoring.',
                          status: 'REFERENCE',
                          ruleId: 'S04',
                      },
                  ];
        if (cause === 'TOXINS')
            return [
                {
                    id: 'SODIUM_CHANNEL',
                    title: 'Sodium-channel blocker toxicity',
                    guidance:
                        'Use the Bicarb toxicology protocol. Weight, ECG, sodium and pH guide dosing. 1 to 2 mEq per kg is reference only, pending approval. No automatic repeat.',
                    status: 'DISABLED_PENDING_APPROVAL',
                    ruleId: 'S03',
                },
                {
                    id: 'CCB_MAGNESIUM',
                    title: 'Calcium-channel blocker overdose or magnesium toxicity',
                    guidance:
                        'Calcium per toxicology or emergency protocol. Do not reuse the hyperkalemia dose.',
                    status: 'DISABLED_PENDING_APPROVAL',
                    ruleId: 'S05',
                },
            ];
        return [
            {
                id: cause,
                title: name,
                guidance:
                    'Start the urgent definitive treatment pathway and call expert help. This drug library has no specific order for it.',
                status: 'REFERENCE',
                ruleId: 'S06',
            },
        ];
    });
};
