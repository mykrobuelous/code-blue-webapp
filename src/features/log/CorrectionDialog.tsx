import { useState } from 'react';
import { useConfirm, useSession } from '@/application/context';
import type { CaseEvent } from '@/domain/types';
import { Button } from '@/shared/ui/Button';
import { Choice } from '@/shared/ui/Choice';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { ReasonField } from '@/shared/ui/ReasonField';
import { MinutesSeconds } from '@/shared/ui/TimeField';
import { durationMs } from '@/shared/ui/time';
import { describeEvent } from './describe';

interface Props {
    /** Entry with earlier corrections already applied. */
    event: CaseEvent;
    startedAt: number;
    onClose: () => void;
}

export const CorrectionDialog = ({ event, startedAt, onClose }: Props) => {
    const { clockQuality } = useSession();
    const { busy, error, submit } = useConfirm();
    const [action, setAction] = useState<'VOID' | 'AMEND' | null>(null);
    const [reason, setReason] = useState('');

    const field =
        event.type === 'DRUG_GIVEN' ||
        (event.type === 'INFUSION_STARTED' && event.payload.dose !== null)
            ? 'dose'
            : event.type === 'DEFIB_DELIVERED' || event.type === 'CARDIOVERT_DELIVERED'
              ? 'joules'
              : null;
    const original =
        field === null ? '' : String((event.payload as Record<string, unknown>)[field] ?? '');
    const [value, setValue] = useState(original);

    const offset = event.actualAt === null ? null : Math.floor((event.actualAt - startedAt) / 1000);
    const initialMin = offset === null ? '' : String(Math.floor(offset / 60));
    const initialSec = offset === null ? '' : String(offset % 60);
    const [minutes, setMinutes] = useState(initialMin);
    const [seconds, setSeconds] = useState(initialSec);
    const [unknownTime, setUnknownTime] = useState(event.actualAt === null);

    const valueChanged = field !== null && value !== original;
    const timeChanged =
        unknownTime !== (event.actualAt === null) ||
        (!unknownTime && (minutes !== initialMin || seconds !== initialSec));
    const at = durationMs(minutes, seconds);

    const confirm = () =>
        submit(
            {
                kind: 'CORRECT',
                eventId: event.id,
                reason,
                change:
                    action === 'VOID'
                        ? { action: 'VOID' }
                        : {
                              action: 'AMEND',
                              ...(valueChanged && field ? { [field]: Number(value) } : {}),
                              ...(timeChanged
                                  ? { actualAt: unknownTime || at === null ? null : startedAt + at }
                                  : {}),
                          },
            },
            onClose
        );

    return (
        <Dialog title="Correct entry" onClose={onClose}>
            <p className="font-semibold">{describeEvent(event)}</p>
            <p className="text-muted text-sm">
                The original stays in the log. A correction is added and all counts and timers are
                recalculated.
            </p>
            <Choice
                label="What is wrong?"
                columns={2}
                value={action}
                options={[
                    { value: 'AMEND', label: field ? 'Value or time' : 'Time' },
                    { value: 'VOID', label: 'It did not happen' },
                ]}
                onChange={setAction}
            />
            {action === 'AMEND' && (
                <>
                    {field && (
                        <label className="text-sm font-semibold">
                            {field === 'dose' ? 'Actual dose' : 'Actual energy (J)'}
                            <input
                                inputMode="decimal"
                                className="border-line mt-1 min-h-12 w-full rounded-xl border px-3 text-lg"
                                value={value}
                                onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))}
                            />
                        </label>
                    )}
                    <div className="flex flex-col gap-1">
                        <span className="text-sm font-semibold">Actual time on the code clock</span>
                        {!unknownTime && (
                            <MinutesSeconds
                                minutes={minutes}
                                seconds={seconds}
                                onChange={(m, s) => {
                                    setMinutes(m);
                                    setSeconds(s);
                                }}
                            />
                        )}
                        <label className="flex min-h-12 items-center gap-3 text-sm">
                            <input
                                type="checkbox"
                                className="size-6"
                                checked={unknownTime}
                                onChange={(e) => setUnknownTime(e.target.checked)}
                            />
                            Time is not known
                        </label>
                    </div>
                </>
            )}
            {action && (
                <ReasonField
                    label="Reason"
                    reasons={['Entered by mistake', 'Wrong value', 'Wrong time']}
                    value={reason}
                    onChange={setReason}
                />
            )}
            {clockQuality === 'RECONCILE' && action === 'AMEND' && (
                <Notice tone="warn">
                    The clock needs a check. Reconcile it before changing times.
                </Notice>
            )}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="primary"
                className="min-h-14"
                disabled={
                    busy ||
                    !action ||
                    !reason.trim() ||
                    (action === 'AMEND' && !valueChanged && !timeChanged)
                }
                onClick={confirm}
            >
                Add correction
            </Button>
        </Dialog>
    );
};
