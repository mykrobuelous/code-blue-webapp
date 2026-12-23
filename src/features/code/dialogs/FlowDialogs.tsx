import { useState } from 'react';
import { useConfirm, useController } from '@/application/context';
import { getMedication, getOrder } from '@/domain/medications';
import { getStockProfile } from '@/domain/profiles';
import type { CaseState, Counts, EnergySequenceChoice, MedicationAdvice } from '@/domain/types';
import { OrderDetails } from '@/features/medications/OrderDetails';
import { formatDuration } from '@/shared/format';
import { Button } from '@/shared/ui/Button';
import { Choice } from '@/shared/ui/Choice';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { ReasonField } from '@/shared/ui/ReasonField';
import { MinutesSeconds } from '@/shared/ui/TimeField';
import { durationMs } from '@/shared/ui/time';

interface CloseProps {
    onClose: () => void;
}

export const RoscDialog = ({ onClose }: CloseProps) => {
    const controller = useController();
    const { busy, error, submit } = useConfirm();
    return (
        <Dialog title="Confirm ROSC" onClose={onClose}>
            <p className="text-sm">
                Confirm only with a definite central pulse or other objective evidence of
                circulation. Heart sounds or an organized rhythm alone are not enough.
            </p>
            <p className="text-sm">
                Arrest prompts and the arrest clock will stop. History is kept.
            </p>
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="success"
                className="min-h-14 text-base"
                disabled={busy}
                onClick={() => submit({ kind: 'ROSC', actualAt: controller.clock.now() }, onClose)}
            >
                Definite circulation: confirm ROSC
            </Button>
        </Dialog>
    );
};

export const EndDialog = ({ onClose, thenNew }: CloseProps & { thenNew: boolean }) => {
    const controller = useController();
    const { busy, error, submit } = useConfirm();
    const [reason, setReason] = useState('');
    return (
        <Dialog
            title={thenNew ? 'End this session and start new' : 'End simulation'}
            onClose={onClose}
        >
            <p className="text-sm">
                The record becomes read only and stays in the event log. This app never advises when
                to stop resuscitation.
            </p>
            <ReasonField
                label="Reason"
                reasons={['Scenario complete', 'Instructor stopped', 'Started by mistake']}
                value={reason}
                onChange={setReason}
            />
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="primary"
                className="min-h-14 text-base"
                disabled={busy || !reason.trim()}
                onClick={() =>
                    submit({ kind: 'END', reason }, () => {
                        if (thenNew) controller.clearEnded();
                        onClose();
                    })
                }
            >
                {thenNew ? 'End and open a new code' : 'End simulation'}
            </Button>
        </Dialog>
    );
};

export const RearrestReviewDialog = ({
    state,
    counts,
    now,
    onClose,
}: CloseProps & { state: CaseState; counts: Counts; now: number }) => {
    const { busy, error, submit } = useConfirm();
    const [resume, setResume] = useState<'YES' | 'NO' | null>(null);
    const lastShock = state.electrical.filter((e) => e.kind === 'DEFIB').at(-1);
    const [energy, setEnergy] = useState<EnergySequenceChoice | null>(
        lastShock ? null : 'RESTART_SEQUENCE'
    );
    const lastEpi = state.doses.filter((d) => d.drug === 'EPINEPHRINE' && d.duringArrest).at(-1);
    return (
        <Dialog title="Review earlier treatment" onClose={onClose}>
            <p className="text-sm font-semibold">Do not delay CPR or DEFIB for this review.</p>
            <ul className="list-disc pl-5 text-sm">
                <li>
                    Epi: {counts.epiArrestDosesCase} doses, {counts.epiArrestMgCase} mg
                    {lastEpi &&
                        (lastEpi.actualAt === null
                            ? ', last time unknown'
                            : `, last ${formatDuration(now - lastEpi.actualAt)} ago`)}
                </li>
                <li>
                    Amio: {counts.amioArrestMgCase} mg in arrest, {counts.amioInfusionMgCase} mg
                    with pulse
                </li>
                <li>
                    DEFIB: {counts.arrestDefibCase} in arrest
                    {lastShock && `, last ${lastShock.joules} J`}
                </li>
            </ul>
            <Choice
                label="Routine drug prompts in this arrest"
                columns={2}
                value={resume}
                options={[
                    { value: 'YES', label: 'Resume, count earlier doses' },
                    { value: 'NO', label: 'Keep off, clinician decides' },
                ]}
                onChange={setResume}
            />
            {lastShock && (
                <Choice
                    label="DEFIB energy"
                    columns={2}
                    value={energy}
                    options={[
                        {
                            value: 'CONTINUE_AT_LAST',
                            label: `At least the last ${lastShock.joules} J`,
                        },
                        { value: 'RESTART_SEQUENCE', label: 'Start the sequence again' },
                    ]}
                    onChange={setEnergy}
                />
            )}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="primary"
                className="min-h-14 text-base"
                disabled={busy || !resume || !energy}
                onClick={() =>
                    submit(
                        {
                            kind: 'REARREST_REVIEW',
                            resumeRoutineDrugs: resume === 'YES',
                            energy: energy!,
                        },
                        onClose
                    )
                }
            >
                Confirm review
            </Button>
        </Dialog>
    );
};

export const DoseReviewDialog = ({
    advice,
    state,
    onClose,
}: CloseProps & { advice: MedicationAdvice; state: CaseState }) => {
    const { busy, error, submit } = useConfirm();
    const med = getMedication(advice.drug);
    const doses = state.doses.filter((d) => d.drug === advice.drug);
    return (
        <Dialog title={`Review ${med.name}`} onClose={onClose}>
            <ul className="list-disc pl-5 text-sm">
                {doses.map((d) => (
                    <li key={d.eventId}>
                        {d.dose} {d.unit} {d.route} at{' '}
                        {d.actualAt === null
                            ? 'unknown time'
                            : formatDuration(d.actualAt - state.startedAt)}
                        {d.offPlan && ', outside the suggestion'}
                    </li>
                ))}
            </ul>
            <p className="text-sm">
                Confirm these doses are correct. Prompts then continue from the recorded doses and
                times. If one is wrong, close this and correct it in the event log.
            </p>
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="primary"
                className="min-h-14 text-base"
                disabled={busy}
                onClick={() => submit({ kind: 'DOSE_REVIEW', drug: advice.drug }, onClose)}
            >
                Doses are correct: resume prompts
            </Button>
        </Dialog>
    );
};

export const PreparationDialog = ({
    advice,
    stockProfileId,
    onClose,
}: CloseProps & { advice: MedicationAdvice; stockProfileId: string }) => (
    <Dialog title={`${getMedication(advice.drug).name} preparation`} onClose={onClose}>
        <OrderDetails
            order={getOrder(advice.preparationId!)}
            showExamples={getStockProfile(stockProfileId).showExamples}
        />
    </Dialog>
);

export const ReconcileDialog = ({ onClose }: CloseProps) => {
    const controller = useController();
    const { busy, error, run } = useConfirm();
    const anchor = controller.lastCertainEvent();
    const [suggestions] = useState(() => {
        if (!anchor) return [];
        const device = controller.clock.deviceNow() - anchor.recordedAt;
        const app = controller.clock.now() - anchor.recordedAt;
        return [
            { label: 'Device clock', ms: device },
            ...(Math.abs(device - app) > 1000 ? [{ label: 'App timer', ms: app }] : []),
        ].filter((s) => s.ms >= 0);
    });
    const [minutes, setMinutes] = useState('');
    const [seconds, setSeconds] = useState('');
    const elapsed = durationMs(minutes, seconds);
    const fill = (ms: number) => {
        const total = Math.round(ms / 1000);
        setMinutes(String(Math.floor(total / 60)));
        setSeconds(String(total % 60));
    };
    return (
        <Dialog title="Check the clock" onClose={onClose}>
            <p className="text-sm">
                The app was closed or the device time changed, so elapsed time cannot be trusted.
                History is safe. Compare with a wall clock or the paper record.
            </p>
            <p className="text-sm font-semibold">
                How long ago was the last reliable entry recorded?
            </p>
            <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                    <Button key={s.label} onClick={() => fill(s.ms)}>
                        {s.label} says {formatDuration(s.ms)}
                    </Button>
                ))}
            </div>
            <MinutesSeconds
                minutes={minutes}
                seconds={seconds}
                suffix="ago"
                onChange={(m, s) => {
                    setMinutes(m);
                    setSeconds(s);
                }}
            />
            <p className="text-muted text-sm">
                If you do not know, close this. Timed prompts stay in review and you can still
                record treatment.
            </p>
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="primary"
                className="min-h-14 text-base"
                disabled={busy || elapsed === null}
                onClick={() => run((id) => controller.reconcile(id, elapsed!), onClose)}
            >
                Confirm elapsed time
            </Button>
        </Dialog>
    );
};
