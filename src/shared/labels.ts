import type {
    AssessmentInput,
    BradySubtype,
    DoseAdvice,
    EnergyAdvice,
    MedStatus,
    MedicationAdvice,
    Phase,
} from '@/domain/types';

export const circulationLabel = {
    ABSENT: 'No pulse',
    PRESENT: 'With pulse',
    UNCERTAIN: 'Pulse uncertain',
} as const;

export const bradyLabel: Record<BradySubtype, string> = {
    SINUS: 'Sinus',
    JUNCTIONAL: 'Junctional',
    AF_SLOW: 'Slow AF',
    MOBITZ_I: 'Mobitz I',
    MOBITZ_II: 'Mobitz II',
    COMPLETE_BLOCK: 'Complete block',
    VENT_ESCAPE: 'Ventricular escape',
    OTHER: 'Other',
    UNKNOWN: 'Unknown',
};

export const phaseLabel: Record<Phase, string> = {
    ASSESS: 'Assessing',
    ARREST_READY: 'Arrest, action pending',
    ARREST_CPR: 'Arrest, CPR',
    PULSE_READY: 'With pulse',
    PULSE_REASSESS: 'With pulse, reassess',
    ROSC: 'ROSC',
    ENDED: 'Ended',
};

export const rhythmLabel = (
    a: Pick<AssessmentInput, 'rhythm' | 'circulation' | 'qt' | 'bradySubtype'>
): string => {
    const subtype = a.bradySubtype === 'UNKNOWN' ? '' : `, ${bradyLabel[a.bradySubtype]}`;
    switch (a.rhythm) {
        case 'VF':
            return 'VF';
        case 'MONO_VT':
            return a.circulation === 'ABSENT' ? 'Pulseless VT' : 'Monomorphic VT';
        case 'POLY_VT':
            return a.qt === 'LONG' ? 'Torsades' : 'Polymorphic VT';
        case 'ASYSTOLE':
            return 'Asystole';
        case 'ORGANIZED_OTHER':
            return a.circulation === 'ABSENT' ? 'PEA' : 'Organized rhythm';
        case 'SVT_REGULAR':
            return 'Regular SVT';
        case 'AF':
            return 'AF';
        case 'AFL':
            return 'AFlutter';
        case 'SINUS_TACH':
            return 'Sinus tachycardia';
        case 'BRADY':
            return `Bradycardia${subtype}`;
        case 'AV_BLOCK':
            return `AV block${subtype}`;
        case 'WIDE_UNKNOWN':
            return 'Wide, uncertain type';
        case 'UNKNOWN':
            return 'Unknown rhythm';
    }
};

/** Text next to the color, so status never depends on color alone. */
export const statusLabel = (m: Pick<MedicationAdvice, 'status' | 'contraindications'>): string => {
    const text: Record<MedStatus, string> = {
        DUE: 'DUE NOW',
        AFTER_DEFIB: 'AFTER DEFIB',
        WAIT: 'WAIT',
        GIVEN: 'GIVEN',
        REVIEW_REQUIRED: 'REVIEW',
        INELIGIBLE: m.contraindications.length > 0 ? 'BLOCKED' : 'NOT NOW',
    };
    return text[m.status];
};

export const doseText = (d: DoseAdvice | null): string | null => {
    if (!d) return null;
    if (d.rateMin !== undefined) return `${d.rateMin} to ${d.rateMax} mcg per min`;
    if (d.amount === null) return null;
    const amount = d.amountMax ? `${d.amount} to ${d.amountMax}` : `${d.amount}`;
    return `${amount} ${d.unit}${d.durationMin ? ` over ${d.durationMin} min` : ''}`;
};

export const energyText = (e: EnergyAdvice): { value: string; note: string } => {
    switch (e.kind) {
        case 'JOULES':
            return { value: `${e.joules} J`, note: 'Simulation example' };
        case 'MAXIMUM_DEVICE_SETTING':
            return { value: 'MAX J', note: 'Highest setting on the device' };
        case 'DEVICE_PROTOCOL_REQUIRED':
            return { value: 'Energy not set', note: 'Device protocol required' };
        case 'CLINICIAN_REVIEW':
            return { value: 'Review energy', note: `Last delivered ${e.lastDelivered} J` };
    }
};
