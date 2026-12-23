import type { Drug, PreparationId } from './types';

/**
 * Reference text transcribed from MA p.7 to p.12 and p.19 and proposal p.10 and p.11.
 * Display only: the engine never reads a dose from these strings.
 */
export interface MedicationOrder {
    id: PreparationId;
    context: string;
    order: string;
    eligibility: string;
    stock: string;
    drugVolume: string;
    diluent: string;
    finalVolume: string;
    route: string;
    rate: string;
    repeat: string;
    maximum: string;
    contraindications: string[];
    warnings: string[];
    /** Orders without any approved simulation preparation. */
    disabled?: boolean;
    source: string;
}

export interface Medication {
    drug: Drug;
    name: string;
    shortName: string;
    indication: string;
    orders: MedicationOrder[];
}

const NOT_VERIFIED = 'Not specified. Pharmacy approval required.';

export const MEDICATIONS: Medication[] = [
    {
        drug: 'EPINEPHRINE',
        name: 'Epinephrine',
        shortName: 'EPI',
        indication: 'Cardiac arrest. Infusion for unstable bradycardia.',
        orders: [
            {
                id: 'EPI_ARREST',
                context: 'Cardiac arrest',
                order: '1 mg IV or IO bolus every 3 minutes',
                eligibility:
                    'PEA or asystole: as soon as possible. VF or pulseless VT: after the second DEFIB.',
                stock: '1 mg in 1 mL',
                drugVolume: '1 mL',
                diluent: '9 mL NSS. Pre-diluted 1 mg in 10 mL needs no dilution.',
                finalVolume: '10 mL',
                route: 'IV or IO',
                rate: 'Bolus',
                repeat: '180 seconds from the last actual dose. Never give catch-up doses.',
                maximum: 'Not specified',
                contraindications: [],
                warnings: [],
                source: 'Rules E01 to E04. AHA 2025 Adult Cardiac Arrest Algorithm.',
            },
            {
                id: 'EPI_INFUSION',
                context: 'Unstable bradycardia',
                order: '2 to 10 mcg per minute IV infusion, titrated to response',
                eligibility: 'Pulse present and Atro ineffective or unsuitable.',
                stock: '4 mg total',
                drugVolume: NOT_VERIFIED,
                diluent: 'D5W',
                finalVolume: '250 mL (16 mcg per mL)',
                route: 'IV',
                rate: '7.5 to 37.5 mL per hour at 16 mcg per mL',
                repeat: 'Continuous. Record start and stop.',
                maximum: '10 mcg per minute',
                contraindications: [],
                warnings: ['Never counts as an arrest dose.'],
                source: 'Rule D05. AHA 2025 Adult Bradycardia Algorithm.',
            },
        ],
    },
    {
        drug: 'AMIODARONE',
        name: 'Amiodarone',
        shortName: 'AMIO',
        indication: 'Refractory VF or pulseless VT. Stable monomorphic VT.',
        orders: [
            {
                id: 'AMIO_ARREST',
                context: 'Refractory VF or pulseless VT',
                order: '300 mg, then 150 mg IV or IO bolus',
                eligibility: 'After the third DEFIB, then after the fifth DEFIB, during CPR.',
                stock: '150 mg in 3 mL',
                drugVolume: '6 mL for 300 mg, 3 mL for 150 mg',
                diluent: 'D5W bolus dilution needs specific product approval.',
                finalVolume: NOT_VERIFIED,
                route: 'IV or IO',
                rate: NOT_VERIFIED,
                repeat: 'One 150 mg dose. The fifth DEFIB threshold is a UK convention.',
                maximum: '450 mg routine arrest total',
                contraindications: ['Torsades', 'PEA or asystole', 'Long QT history: review'],
                warnings: ['Never combine 300 mg and 150 mg in one bolus.'],
                source: 'Rules M01 to M04. AHA 2025 and Resuscitation Council UK 2025.',
            },
            {
                id: 'AMIO_PULSE',
                context: 'Stable monomorphic VT with a pulse',
                order: '150 mg IV over 10 minutes',
                eligibility: 'Stable, clinician review done, no relevant contraindication.',
                stock: '150 mg in 3 mL',
                drugVolume: '3 mL',
                diluent: '97 mL D5W',
                finalVolume: '100 mL',
                route: 'IV',
                rate: '600 mL per hour',
                repeat: 'Only on a new approved order.',
                maximum: NOT_VERIFIED,
                contraindications: ['Pre-excited AF or flutter', 'Long QT or torsades'],
                warnings: [],
                source: 'Rule D06. AHA 2025 Adult Tachyarrhythmia Algorithm.',
            },
        ],
    },
    {
        drug: 'ATROPINE',
        name: 'Atropine',
        shortName: 'ATRO',
        indication: 'Unstable bradycardia with a pulse',
        orders: [
            {
                id: 'ATROPINE',
                context: 'Unstable bradycardia',
                order: '1 mg IV bolus every 3 to 5 minutes',
                eligibility:
                    'Persistent compromise with sinus, junctional, slow AF or Mobitz I rhythm.',
                stock: '1 mg in 1 mL',
                drugVolume: '1 mL',
                diluent: 'None',
                finalVolume: '1 mL',
                route: 'IV',
                rate: 'Bolus',
                repeat: 'At least 180 seconds later, if compromise is confirmed again.',
                maximum: '3 mg',
                contraindications: ['Heart transplant', 'Suspected drug toxicity: expert review'],
                warnings: ['May fail in high-grade block. Do not delay pacing escalation.'],
                source: 'Rules D03 and D04. AHA 2025 Adult Bradycardia Algorithm.',
            },
        ],
    },
    {
        drug: 'ADENOSINE',
        name: 'Adenosine',
        shortName: 'ADENO',
        indication: 'Stable regular SVT',
        orders: [
            {
                id: 'ADENOSINE',
                context: 'Stable regular SVT',
                order: '6 mg rapid IV push, then 12 mg if SVT persists',
                eligibility: 'Vagal maneuvers unsuccessful or inappropriate, safety checks clear.',
                stock: '6 mg in 2 mL',
                drugVolume: '2 mL for 6 mg, 4 mL for 12 mg',
                diluent: 'None',
                finalVolume: '2 mL, then 4 mL',
                route: 'IV',
                rate: 'Push over 1 to 2 seconds, then immediate NSS flush',
                repeat: 'After 1 to 2 minutes and a new assessment.',
                maximum: 'Two routine doses. No automatic third dose.',
                contraindications: [
                    'Asthma or active bronchospasm',
                    'Significant AV block',
                    'Pre-excitation',
                    'Irregular wide rhythm',
                ],
                warnings: ['Central IV access or heart transplant needs a dose review.'],
                source: 'Rules D01 and D02. AHA 2025 Adult Tachyarrhythmia Algorithm.',
            },
        ],
    },
    {
        drug: 'MAGNESIUM_SULFATE',
        name: 'Magnesium sulfate',
        shortName: 'MgSO4',
        indication: 'Long QT torsades',
        orders: [
            {
                id: 'MAGNESIUM_PULSE',
                context: 'Long QT torsades with circulation',
                order: '2 g IV over 15 minutes. Reference range 1 to 2 g.',
                eligibility: 'Long QT torsades. DEFIB comes first if sustained.',
                stock: '50% solution',
                drugVolume: '4 mL',
                diluent: '46 mL NSS',
                finalVolume: '50 mL',
                route: 'IV',
                rate: '200 mL per hour',
                repeat: 'Clinician review, renal function and prior dose first.',
                maximum: NOT_VERIFIED,
                contraindications: [],
                warnings: ['No routine use in normal QT polymorphic VT, VF, PEA or asystole.'],
                source: 'Rule D07. AHA 2025 Adult Advanced Life Support.',
            },
            {
                id: 'MAGNESIUM_ARREST',
                context: 'Long QT torsades in cardiac arrest',
                order: 'Per approved arrest protocol only',
                eligibility: 'Pulseless long QT torsades, after DEFIB.',
                stock: NOT_VERIFIED,
                drugVolume: NOT_VERIFIED,
                diluent: NOT_VERIFIED,
                finalVolume: NOT_VERIFIED,
                route: NOT_VERIFIED,
                rate: NOT_VERIFIED,
                repeat: 'Clinician review',
                maximum: NOT_VERIFIED,
                contraindications: [],
                warnings: ['Do not reuse the stable circulation preparation.'],
                disabled: true,
                source: 'Rule D07. Arrest preparation is unresolved.',
            },
        ],
    },
    {
        drug: 'CALCIUM_GLUCONATE',
        name: 'Calcium gluconate 10%',
        shortName: 'CalGluc',
        indication: 'Selected causes only: hyperkalemia with ECG toxicity, hypocalcemia',
        orders: [
            {
                id: 'CALCIUM_HYPERK',
                context: 'Severe hyperkalemia with circulation',
                order: '30 mL containing 3 g IV',
                eligibility: 'ECG toxicity with circulation, cause selected by a clinician.',
                stock: '10% solution. Ampoule size and manufacturer unknown.',
                drugVolume: '30 mL',
                diluent: 'Some product labels require dilution.',
                finalVolume: NOT_VERIFIED,
                route: 'IV',
                rate: 'UK example: 10 minutes if the product permits. A 200 mg per minute label limit means at least 15 minutes for 3 g.',
                repeat: 'No clock-based repeat.',
                maximum: NOT_VERIFIED,
                contraindications: [],
                warnings: [
                    'Never mix with Bicarb in the same syringe or unflushed line.',
                    'Does not lower potassium. Potassium-lowering therapy is still needed.',
                    'Hypocalcemia is a separate 1 to 2 g regimen.',
                ],
                source: 'Rule D08. Resuscitation Council UK 2025 Special Circumstances.',
            },
            {
                id: 'CALCIUM_ARREST',
                context: 'Suspected hyperkalemic arrest',
                order: 'Disabled pending pharmacy and committee approval',
                eligibility: 'None. UK arrest guidance specifies calcium chloride.',
                stock: NOT_VERIFIED,
                drugVolume: NOT_VERIFIED,
                diluent: NOT_VERIFIED,
                finalVolume: NOT_VERIFIED,
                route: NOT_VERIFIED,
                rate: NOT_VERIFIED,
                repeat: 'None',
                maximum: NOT_VERIFIED,
                contraindications: [],
                warnings: ['Do not substitute CalGluc for calcium chloride automatically.'],
                disabled: true,
                source: 'Proposal p.11 and rule D08.',
            },
        ],
    },
    {
        drug: 'SODIUM_BICARBONATE',
        name: 'Sodium bicarbonate 8.4%',
        shortName: 'BICARB',
        indication: 'Selected hyperkalemic arrest. Sodium-channel blocker toxicity.',
        orders: [
            {
                id: 'BICARB_HYPERK_ARREST',
                context: 'Selected hyperkalemic arrest',
                order: '50 mEq IV, UK reference example',
                eligibility: 'Cause selected by a clinician and an approved protocol.',
                stock: '8.4% solution',
                drugVolume: '50 mL',
                diluent: NOT_VERIFIED,
                finalVolume: '50 mL',
                route: 'IV',
                rate: NOT_VERIFIED,
                repeat: 'No clock-based repeat.',
                maximum: NOT_VERIFIED,
                contraindications: [],
                warnings: [
                    'Never mix with calcium in the same syringe or unflushed line.',
                    'No routine use for a long arrest alone.',
                    'Toxicology use is weight based and needs a separate approved pathway.',
                ],
                source: 'Rule D08. Resuscitation Council UK 2025 Special Circumstances.',
            },
        ],
    },
];

export const getMedication = (drug: Drug): Medication => MEDICATIONS.find((m) => m.drug === drug)!;

export const getOrder = (id: PreparationId): MedicationOrder =>
    MEDICATIONS.flatMap((m) => m.orders).find((o) => o.id === id)!;
