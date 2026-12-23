import { twMerge } from 'tailwind-merge';
import { getMedication } from '@/domain/medications';
import type { MedStatus, MedicationAdvice } from '@/domain/types';
import { formatCountdown } from '@/shared/format';
import { doseText, statusLabel } from '@/shared/labels';
import { Button } from '@/shared/ui/Button';

const ORDER: MedStatus[] = ['DUE', 'AFTER_DEFIB', 'WAIT', 'REVIEW_REQUIRED', 'GIVEN', 'INELIGIBLE'];

const BADGE: Record<MedStatus, string> = {
    DUE: 'bg-med text-white',
    AFTER_DEFIB: 'border border-med text-med-dark',
    WAIT: 'border border-med text-med-dark',
    REVIEW_REQUIRED: 'bg-navy text-white',
    GIVEN: 'bg-ok text-white',
    INELIGIBLE: 'border border-muted text-muted',
};

interface Props {
    meds: MedicationAdvice[];
    emptyText: string;
    onRecord: (m: MedicationAdvice) => void;
    onPreparation: (m: MedicationAdvice) => void;
    onReviewDose: (m: MedicationAdvice) => void;
}

export const MedicationCard = ({
    meds,
    emptyText,
    onRecord,
    onPreparation,
    onReviewDose,
}: Props) => {
    const sorted = [...meds].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
    return (
        <section
            aria-label="Medications"
            className="border-med/40 bg-med-tint text-med-dark flex flex-col gap-3 rounded-2xl border p-3"
        >
            <div className="text-xs font-semibold tracking-wide">MEDICATIONS</div>
            {sorted.length === 0 && <p className="text-navy text-sm">{emptyText}</p>}
            {sorted.map((m, i) => {
                const med = getMedication(m.drug);
                const dose = doseText(m.dose);
                const quiet = m.status === 'INELIGIBLE';
                return (
                    <article
                        key={m.drug}
                        aria-label={med.name}
                        className={twMerge(
                            'flex flex-col gap-1',
                            i > 0 && 'border-med/25 border-t pt-3'
                        )}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className={twMerge('text-lg font-extrabold', quiet && 'text-sm')}>
                                {med.shortName}
                            </span>
                            <span
                                className={twMerge(
                                    'rounded-md px-1.5 py-0.5 text-xs font-bold',
                                    BADGE[m.status]
                                )}
                            >
                                {statusLabel(m)}
                                {m.waitMs !== undefined && ` ${formatCountdown(m.waitMs)}`}
                            </span>
                        </div>
                        {dose && !quiet && (
                            <div className="text-xl leading-tight font-extrabold">{dose}</div>
                        )}
                        <p className="text-navy text-sm">
                            {dose && !quiet && `${m.dose!.routes.join(' or ')}. `}
                            {m.timing}
                        </p>
                        {m.status === 'REVIEW_REQUIRED' && (
                            <p className="text-navy text-xs">{m.reason}</p>
                        )}
                        {m.contraindications.length > 0 && (
                            <p className="text-urgent-dark text-xs font-bold">
                                Contraindication: {m.contraindications.join(', ')}
                            </p>
                        )}
                        {!quiet &&
                            m.warnings.map((w) => (
                                <p key={w} className="text-navy text-xs">
                                    {w}
                                </p>
                            ))}
                        {!quiet && m.preparationId && (
                            <button
                                type="button"
                                onClick={() => onPreparation(m)}
                                className="min-h-12 text-left text-sm font-semibold underline"
                            >
                                Preparation: not verified
                            </button>
                        )}
                        {(m.status === 'DUE' || m.status === 'AFTER_DEFIB') && (
                            <Button
                                tone="med"
                                disabled={m.status !== 'DUE'}
                                onClick={() => onRecord(m)}
                            >
                                {m.status === 'DUE'
                                    ? `Record ${med.shortName}`
                                    : 'Record after DEFIB'}
                            </Button>
                        )}
                        {m.needsDoseReview && (
                            <Button onClick={() => onReviewDose(m)}>Review prior dose</Button>
                        )}
                    </article>
                );
            })}
        </section>
    );
};
