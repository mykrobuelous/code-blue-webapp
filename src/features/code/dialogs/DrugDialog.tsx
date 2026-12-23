import { useState } from 'react';
import { useConfirm, useController } from '@/application/context';
import { getMedication } from '@/domain/medications';
import type { DoseUnit, Drug, MedicationAdvice, Route } from '@/domain/types';
import { doseText } from '@/shared/labels';
import { Button } from '@/shared/ui/Button';
import { Choice } from '@/shared/ui/Choice';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { ReasonField } from '@/shared/ui/ReasonField';
import { TimeField, type TimeChoice } from '@/shared/ui/TimeField';
import { resolveTime } from '@/shared/ui/time';

interface Props {
    drug: Drug;
    /** The card that opened this form, or null for a separate record. */
    advice: MedicationAdvice | null;
    onClose: () => void;
}

const UNITS: Record<Drug, DoseUnit> = {
    EPINEPHRINE: 'mg',
    AMIODARONE: 'mg',
    ATROPINE: 'mg',
    ADENOSINE: 'mg',
    MAGNESIUM_SULFATE: 'g',
    CALCIUM_GLUCONATE: 'g',
    SODIUM_BICARBONATE: 'mEq',
};
const REASONS = [
    'Team leader decision',
    'Recorded late',
    'Different local protocol',
    'Actual dose differed',
];

export const DrugDialog = ({ drug, advice, onClose }: Props) => {
    const controller = useController();
    const { busy, error, submit } = useConfirm();
    const med = getMedication(drug);
    const unit = UNITS[drug];
    const due = advice?.status === 'DUE' ? advice.dose : null;
    const routes: Route[] = due?.routes ?? ['IV', 'IO'];

    const [kind, setKind] = useState<'BOLUS' | 'INFUSION'>(due?.kind ?? 'BOLUS');
    const [dose, setDose] = useState(due?.amount != null ? String(due.amount) : '');
    const [rate, setRate] = useState('');
    const [route, setRoute] = useState<Route | null>(routes.length === 1 ? routes[0] : null);
    const [indication, setIndication] = useState(advice?.indication ?? '');
    const [time, setTime] = useState<TimeChoice>({ kind: 'NOW' });
    const [reason, setReason] = useState('');

    const titrated = kind === 'INFUSION' && drug === 'EPINEPHRINE';
    const offPlan = !due || due.kind !== kind || Number(dose) !== due.amount;
    const amountReady = titrated ? Number(rate) > 0 : Number(dose) > 0;
    const ready = amountReady && route !== null && indication.trim() && (!offPlan || reason.trim());

    const confirm = () => {
        if (!route) return;
        const common = {
            drug,
            route,
            indication: indication.trim(),
            actualAt: resolveTime(time, controller.clock.now()),
            reason: reason || undefined,
        };
        return submit(
            kind === 'BOLUS'
                ? { kind: 'DRUG', dose: Number(dose), unit, ...common }
                : {
                      kind: 'INFUSION_START',
                      dose: titrated ? null : Number(dose),
                      unit: titrated ? null : unit,
                      rate: rate ? Number(rate) : null,
                      rateUnit: rate ? (titrated ? 'mcg/min' : 'mg/min') : null,
                      ...common,
                  },
            onClose
        );
    };

    return (
        <Dialog title={`Record ${med.name}`} onClose={onClose}>
            {due ? (
                <Notice tone="warn">
                    Suggested: <strong>{doseText(due)}</strong>, {due.routes.join(' or ')}.
                    Unapproved simulation reference.
                </Notice>
            ) : (
                <Notice tone="info">
                    This is not the current suggestion. It will be recorded as a clinician decision.
                </Notice>
            )}
            {!due && (
                <Choice
                    label="Type"
                    columns={2}
                    value={kind}
                    options={[
                        { value: 'BOLUS', label: 'Bolus' },
                        { value: 'INFUSION', label: 'Infusion started' },
                    ]}
                    onChange={setKind}
                />
            )}
            {titrated ? (
                <label className="text-sm font-semibold">
                    Actual rate (mcg per minute)
                    <input
                        inputMode="decimal"
                        className="border-line mt-1 min-h-14 w-full rounded-xl border px-3 text-2xl font-bold"
                        value={rate}
                        onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))}
                    />
                </label>
            ) : (
                <label className="text-sm font-semibold">
                    {kind === 'BOLUS' ? 'Actual dose given' : 'Ordered dose'} ({unit})
                    <input
                        inputMode="decimal"
                        className="border-line mt-1 min-h-14 w-full rounded-xl border px-3 text-2xl font-bold"
                        value={dose}
                        onChange={(e) => setDose(e.target.value.replace(/[^\d.]/g, ''))}
                    />
                </label>
            )}
            <Choice
                label="Route"
                columns={2}
                value={route}
                options={routes.map((r) => ({ value: r, label: r }))}
                onChange={setRoute}
            />
            {!advice?.indication && (
                <Choice
                    label="Indication"
                    columns={2}
                    value={indication || null}
                    options={[...med.orders.map((o) => o.context), 'Other indication'].map((c) => ({
                        value: c,
                        label: c,
                    }))}
                    onChange={setIndication}
                />
            )}
            <TimeField
                label={kind === 'BOLUS' ? 'Time given' : 'Time started'}
                value={time}
                onChange={setTime}
            />
            {offPlan && (
                <ReasonField label="Reason" reasons={REASONS} value={reason} onChange={setReason} />
            )}
            {kind === 'INFUSION' && advice && advice.requiredConfirmations.length > 0 && (
                <p className="text-sm font-medium">
                    By confirming you state: {advice.requiredConfirmations.join('. ')}.
                </p>
            )}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="med"
                className="min-h-14 text-base"
                disabled={busy || !ready}
                onClick={confirm}
            >
                {kind === 'BOLUS'
                    ? `Confirm ${dose ? `${dose} ${unit} ` : ''}given`
                    : 'Confirm infusion started'}
            </Button>
        </Dialog>
    );
};
