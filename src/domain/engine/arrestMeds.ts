import type { Normalized } from '../normalize';
import type { ProtocolProfile } from '../profiles';
import type { CaseState, ClockQuality, DoseRecord, Drug, MedicationAdvice, Route } from '../types';
import { arrestDefibs } from './energy';

const IV_IO: Route[] = ['IV', 'IO'];

/** Latest dose by actual time, or 'UNKNOWN_TIME' when a later dose has no known time. */
export const lastDose = (doses: DoseRecord[]): DoseRecord | 'UNKNOWN_TIME' | null => {
    if (doses.length === 0) return null;
    const timed = doses.filter((d) => d.actualAt !== null);
    const latest = timed.reduce<DoseRecord | null>(
        (a, b) => (a === null || (b.actualAt as number) >= (a.actualAt as number) ? b : a),
        null
    );
    const untimed = doses.filter((d) => d.actualAt === null);
    if (latest === null || untimed.some((d) => d.seq > latest.seq)) return 'UNKNOWN_TIME';
    return latest;
};

export const needsReview = (doses: DoseRecord[]) => doses.some((d) => d.offPlan && !d.reviewed);

export const arrestDoses = (s: CaseState, drug: Drug) =>
    s.doses.filter((d) => d.drug === drug && d.duringArrest);

interface Ctx {
    s: CaseState;
    n: Extract<Normalized, { kind: 'ARREST' }>;
    now: number;
    quality: ClockQuality;
    protocol: ProtocolProfile;
    /** Main action is an immediate DEFIB. */
    defibNow: boolean;
}

/** E01 to E04, MA p.7. */
export const epiRule = ({ s, now, quality, protocol, defibNow }: Ctx): MedicationAdvice => {
    const base = {
        drug: 'EPINEPHRINE' as const,
        indication: 'Cardiac arrest',
        dose: { kind: 'BOLUS' as const, amount: 1, unit: 'mg' as const, routes: IV_IO },
        contraindications: [],
        warnings: [],
        requiredConfirmations: ['Actual dose, route and time given'],
        preparationId: 'EPI_ARREST' as const,
    };
    const doses = arrestDoses(s, 'EPINEPHRINE');
    const review = (ruleId: string, timing: string, reason: string, needsDoseReview = false) => ({
        ...base,
        status: 'REVIEW_REQUIRED' as const,
        ruleId,
        timing,
        reason,
        needsDoseReview,
    });

    if (s.episode?.review === 'PENDING')
        return review(
            'T07',
            'Review prior doses first',
            'New arrest episode. Review recent Epi before a new prompt.'
        );
    if (s.episode && !s.episode.resumeRoutineDrugs)
        return review(
            'T07',
            'Clinician decides',
            'Routine prompts were kept off after the re-arrest review.'
        );

    const last = lastDose(doses);
    if (last === 'UNKNOWN_TIME')
        return review(
            'T05',
            'Last dose time unknown',
            'The time of an earlier Epi dose is unknown, so the next one cannot be calculated.'
        );
    if (needsReview(doses))
        return review(
            'D08',
            'Review last recorded dose',
            'An Epi dose was recorded outside the suggestion. Review it before the next prompt.',
            true
        );

    if (!s.episode?.epiEligible)
        return {
            ...base,
            status: 'INELIGIBLE',
            ruleId: 'E02',
            timing: 'After the second DEFIB',
            reason: 'Epi starts after the second confirmed DEFIB, or at once if PEA or asystole appears.',
        };

    if (last === null)
        return {
            ...base,
            status: defibNow ? 'AFTER_DEFIB' : 'DUE',
            ruleId: arrestDefibs(s).length >= 2 ? 'E02' : 'E01',
            timing: defibNow ? 'After DEFIB, during CPR' : 'Now, during CPR',
            reason: 'First Epi of this arrest is due.',
        };

    if (quality === 'RECONCILE')
        return review(
            'T04',
            'Clock check needed',
            'Timing is uncertain. Reconcile the clock first.'
        );

    const age = now - (last.actualAt as number);
    if (age < protocol.epiIntervalMs)
        return {
            ...base,
            status: 'WAIT',
            ruleId: 'E04',
            timing: 'Every 3 min from the last actual dose',
            reason: 'The last Epi was given less than 3 minutes ago.',
            waitMs: protocol.epiIntervalMs - age,
        };
    return {
        ...base,
        status: defibNow ? 'AFTER_DEFIB' : 'DUE',
        ruleId: 'E03',
        timing: defibNow ? 'After DEFIB, during CPR' : 'Now, during CPR',
        reason: 'At least 3 minutes since the last actual Epi dose.',
        overdueMs: age - protocol.epiIntervalMs,
    };
};

/** M01 to M04, MA p.7. */
export const amioRule = ({ s, n, protocol, defibNow }: Ctx): MedicationAdvice => {
    const doses = arrestDoses(s, 'AMIODARONE');
    const total = doses.reduce((sum, d) => sum + d.dose, 0);
    const defibs = arrestDefibs(s);
    const count = defibs.length;
    const bolus = (amount: number | null) => ({
        kind: 'BOLUS' as const,
        amount,
        unit: 'mg' as const,
        routes: IV_IO,
    });
    const base = {
        drug: 'AMIODARONE' as const,
        indication: 'Refractory VF or pulseless VT',
        dose: null,
        contraindications: [] as string[],
        warnings: total > 0 ? [`Arrest total so far: ${total} mg.`] : [],
        requiredConfirmations: ['Actual dose, route and time given'],
        preparationId: 'AMIO_ARREST' as const,
    };
    const ineligible = (ruleId: string, timing: string, reason: string): MedicationAdvice => ({
        ...base,
        status: 'INELIGIBLE',
        ruleId,
        timing,
        reason,
    });
    const review = (
        ruleId: string,
        timing: string,
        reason: string,
        needsDoseReview = false
    ): MedicationAdvice => ({
        ...base,
        status: 'REVIEW_REQUIRED',
        ruleId,
        timing,
        reason,
        needsDoseReview,
    });

    if (n.rhythm === 'POLY_VT')
        return s.episode?.longQtSeen
            ? {
                  ...ineligible('M03', 'Not for torsades', 'No routine Amio in long QT torsades.'),
                  contraindications: ['Long QT torsades'],
              }
            : review(
                  'M04',
                  'Expert review',
                  'Polymorphic VT needs cause-specific review. No automatic Amio order.'
              );
    if (n.rhythm !== 'VF' && n.rhythm !== 'PULSELESS_VT')
        return ineligible(
            'M03',
            'Not for this rhythm',
            'Amio is held unless VF or pulseless VT is confirmed. Earlier doses still count.'
        );
    if (total >= 450)
        return ineligible('M03', 'No further routine dose', 'Arrest total is 450 mg or more.');

    if (s.episode?.review === 'PENDING')
        return review(
            'T07',
            'Review prior doses first',
            'New arrest episode. Review recent Amio before a new prompt.'
        );
    if (s.episode && !s.episode.resumeRoutineDrugs)
        return review(
            'T07',
            'Clinician decides',
            'Routine prompts were kept off after the re-arrest review.'
        );
    if (doses.some((d) => d.episodeId !== s.episode?.id))
        return review(
            'U05',
            'Clinical approval needed',
            'Amio was given in an earlier arrest. No approved rule covers a repeat after re-arrest.'
        );
    if (s.episode?.polymorphicSeen || s.episode?.longQtSeen)
        return review(
            'M04',
            'Expert review',
            'Polymorphic VT or long QT was recorded in this arrest. A mixed rhythm policy is not approved.'
        );
    if (needsReview(doses))
        return review(
            'D08',
            'Review last recorded dose',
            'An Amio dose was recorded outside the suggestion. Review it before the next prompt.',
            true
        );
    if (total !== 0 && total !== 300)
        return review(
            'M03',
            'Clinician decides',
            `Arrest total is ${total} mg, which the protocol does not cover.`
        );

    const first = total === 0;
    const needed = first ? protocol.amioFirstMinDefib : protocol.amioSecondMinDefib;
    const amount = first ? 300 : 150;
    const ruleId = first ? 'M01' : 'M02';
    const warnings = first
        ? base.warnings
        : [
              ...base.warnings,
              'The fifth DEFIB threshold is a UK convention that still needs local approval.',
          ];

    if (!first && count >= needed) {
        const lastAmioSeq = Math.max(...doses.map((d) => d.seq));
        if (!defibNow && !defibs.some((d) => d.seq > lastAmioSeq))
            return review(
                'U04',
                'Clinician decides',
                'No DEFIB has been recorded since the 300 mg dose. The protocol does not define this interval.'
            );
    }
    if (count >= needed || (defibNow && count === needed - 1))
        return {
            ...base,
            dose: bolus(amount),
            warnings,
            status: defibNow ? 'AFTER_DEFIB' : 'DUE',
            ruleId,
            timing: defibNow ? 'After DEFIB, during CPR' : 'Now, during CPR',
            reason: `${first ? 'First' : 'Second'} Amio dose for VF or pulseless VT that persists after ${needed} DEFIB attempts.`,
        };
    return {
        ...ineligible(
            ruleId,
            `After DEFIB #${needed}`,
            `${count} of ${needed} DEFIB attempts recorded for the ${first ? 'first' : 'second'} dose.`
        ),
        warnings,
    };
};

/** Pulseless polymorphic VT and MgSO4, MA p.10. */
export const torsadesRule = ({ s, n, defibNow }: Ctx): MedicationAdvice[] => {
    if (n.rhythm !== 'POLY_VT') return [];
    const qt = s.assessment?.input.qt;
    const base = {
        drug: 'MAGNESIUM_SULFATE' as const,
        indication: 'Long QT torsades in cardiac arrest',
        dose: null,
        contraindications: [],
        warnings: [],
        requiredConfirmations: ['Clinician review', 'Approved arrest preparation'],
    };
    if (qt === 'LONG')
        return [
            {
                ...base,
                status: 'REVIEW_REQUIRED',
                ruleId: 'D07',
                timing: defibNow ? 'After DEFIB' : 'During CPR',
                reason: 'Long QT torsades. Give MgSO4 only per the approved arrest protocol.',
                warnings: ['Do not reuse the stable circulation preparation.'],
                preparationId: 'MAGNESIUM_ARREST',
            },
        ];
    return [
        {
            ...base,
            status: 'INELIGIBLE',
            ruleId: 'D07',
            timing: qt === 'NORMAL' ? 'Not routine' : 'QT unknown',
            reason:
                qt === 'NORMAL'
                    ? 'No routine MgSO4 in normal QT polymorphic VT.'
                    : 'QT is unknown. Obtain prior QT context; no automatic QT-specific drug.',
            preparationId: null,
        },
    ];
};
