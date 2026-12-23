import { CAUSES } from '@/domain/engine';
import { getMedication } from '@/domain/medications';
import type { CaseEvent } from '@/domain/types';
import { circulationLabel, rhythmLabel } from '@/shared/labels';

/** One plain sentence per ledger entry. */
export const describeEvent = (e: CaseEvent): string => {
    switch (e.type) {
        case 'START_CASE':
            return 'Session started';
        case 'ASSESS_CONFIRMED': {
            const a = e.payload.input;
            if (a.scope !== 'ADULT') return 'Assessment: not an adult';
            const stability = a.stability === 'UNKNOWN' ? '' : `, ${a.stability.toLowerCase()}`;
            return `Assessment: ${circulationLabel[a.circulation].toLowerCase()}, ${rhythmLabel(a)}${stability}${e.payload.early ? ' (early check)' : ''}`;
        }
        case 'CPR_STARTED':
            return 'CPR started or resumed';
        case 'DEFIB_DELIVERED':
            return `DEFIB ${e.payload.joules} J, SYNC OFF${e.payload.syncException ? ' (sync not achieved)' : ''}`;
        case 'CARDIOVERT_DELIVERED':
            return `CARDIOVERT ${e.payload.joules} J, SYNC ON`;
        case 'DRUG_GIVEN':
            return `${getMedication(e.payload.drug).name} ${e.payload.dose} ${e.payload.unit} ${e.payload.route}`;
        case 'INFUSION_STARTED': {
            const { drug, dose, unit, rate, route } = e.payload;
            const amount = [
                dose !== null && `${dose} ${unit}`,
                rate !== null && `${rate} mcg per min`,
            ]
                .filter(Boolean)
                .join(', ');
            return `${getMedication(drug).name} infusion started, ${amount} ${route}`;
        }
        case 'INFUSION_STOPPED':
            return e.payload.completed ? 'Infusion completed' : 'Infusion stopped early';
        case 'ROSC_CONFIRMED':
            return 'ROSC confirmed';
        case 'REARREST_CONFIRMED':
            return 'Re-arrest recorded';
        case 'REARREST_REVIEWED':
            return `Earlier treatment reviewed. Drug prompts ${e.payload.resumeRoutineDrugs ? 'resumed' : 'kept off'}`;
        case 'DOSE_REVIEWED':
            return `${getMedication(e.payload.drug).name} doses reviewed`;
        case 'CAUSE_NOTED':
            return `${CAUSES.find((c) => c.id === e.payload.cause)!.name}: ${e.payload.evidence.toLowerCase()}`;
        case 'NOTE_ADDED':
            return `Note: ${e.payload.text}`;
        case 'CORRECTION':
            return e.payload.action === 'VOID'
                ? 'Correction: entry voided'
                : 'Correction: entry changed';
        case 'CLOCK_RECONCILED':
            return 'Clock reconciled';
        case 'END_CASE':
            return 'Session ended';
    }
};
