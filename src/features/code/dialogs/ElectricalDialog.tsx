import { useState } from 'react';
import { useConfirm, useController } from '@/application/context';
import type { Recommendation } from '@/domain/types';
import { Button } from '@/shared/ui/Button';
import { Choice } from '@/shared/ui/Choice';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { ReasonField } from '@/shared/ui/ReasonField';
import { TimeField, type TimeChoice } from '@/shared/ui/TimeField';
import { resolveTime } from '@/shared/ui/time';

interface Props {
    device: 'DEFIB' | 'CARDIOVERT';
    /** The current recommendation, or null for a separate or late record. */
    rec: Recommendation | null;
    assessmentId: string | null;
    inArrest: boolean;
    onClose: () => void;
}

const REASONS = ['Recorded late', 'Team leader decision', 'Different local protocol'];

export const ElectricalDialog = ({ device, rec, assessmentId, inArrest, onClose }: Props) => {
    const controller = useController();
    const { busy, error, submit } = useConfirm();
    const suggested = rec?.energy?.kind === 'JOULES' ? rec.energy.joules : null;
    const [joules, setJoules] = useState(suggested === null ? '' : String(suggested));
    const [time, setTime] = useState<TimeChoice>({ kind: 'NOW' });
    const [syncOff, setSyncOff] = useState(false);
    const [cpr, setCpr] = useState(inArrest && rec !== null);
    const [reason, setReason] = useState('');
    const actualDevice = device === 'CARDIOVERT' && syncOff ? 'DEFIB' : device;
    const needsReason = rec === null || syncOff;

    return (
        <Dialog
            title={rec ? `Record ${rec.title}` : `Record a separate ${device}`}
            onClose={onClose}
        >
            <p className="text-muted text-sm">
                Record only energy that was actually delivered. Not charging or canceled attempts.
            </p>
            <label className="text-sm font-semibold">
                Delivered energy (J)
                <input
                    inputMode="numeric"
                    className="border-line mt-1 min-h-14 w-full rounded-xl border px-3 text-2xl font-bold"
                    value={joules}
                    onChange={(e) => setJoules(e.target.value.replace(/\D/g, ''))}
                />
            </label>
            {suggested !== null && (
                <p className="text-muted text-sm">
                    {suggested} J is a simulation example. Change it if the device delivered another
                    value.
                </p>
            )}
            {device === 'CARDIOVERT' && rec ? (
                <>
                    <Choice
                        label="Delivery mode"
                        columns={2}
                        value={syncOff ? 'OFF' : 'ON'}
                        options={[
                            { value: 'ON', label: 'SYNC ON' },
                            { value: 'OFF', label: 'SYNC OFF' },
                        ]}
                        onChange={(v) => {
                            setSyncOff(v === 'OFF');
                            setReason('');
                        }}
                    />
                    {syncOff && (
                        <Notice tone="urgent">
                            Emergency exception only: synchronization could not be achieved and the
                            patient was critical.
                        </Notice>
                    )}
                </>
            ) : (
                <p className="text-sm font-bold">
                    Mode: {device === 'DEFIB' ? 'SYNC OFF' : 'SYNC ON'}
                </p>
            )}
            {needsReason && (
                <ReasonField
                    label="Reason"
                    reasons={syncOff ? ['Sync could not be achieved'] : REASONS}
                    value={reason}
                    onChange={setReason}
                />
            )}
            <TimeField label="Time delivered" value={time} onChange={setTime} />
            {inArrest && (
                <label className="flex min-h-12 items-center gap-3 text-sm font-semibold">
                    <input
                        type="checkbox"
                        className="size-6"
                        checked={cpr}
                        onChange={(e) => setCpr(e.target.checked)}
                    />
                    CPR resumed right after delivery
                </label>
            )}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Button
                tone="urgent"
                className="min-h-14 text-base"
                disabled={busy || joules === '' || (needsReason && !reason.trim())}
                onClick={() =>
                    submit(
                        {
                            kind: 'ELECTRICAL',
                            device: actualDevice,
                            joules: Number(joules),
                            assessmentId: rec ? assessmentId : null,
                            actualAt: resolveTime(time, controller.clock.now()),
                            cprResumed: cpr,
                            syncException: syncOff,
                            reason: reason || undefined,
                        },
                        onClose
                    )
                }
            >
                Confirm {joules ? `${joules} J ` : ''}delivered
            </Button>
        </Dialog>
    );
};
