import { useState } from 'react';
import { useConfirm, useController } from '@/application/context';
import { MEDICATIONS } from '@/domain/medications';
import type { CaseState, Drug } from '@/domain/types';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { TimeField, type TimeChoice } from '@/shared/ui/TimeField';
import { resolveTime } from '@/shared/ui/time';

interface Props {
    state: CaseState;
    onDrug: (drug: Drug) => void;
    onElectrical: (device: 'DEFIB' | 'CARDIOVERT') => void;
    onClose: () => void;
}

/** Records what really happened, including anything the app did not suggest. */
export const RecordEventDialog = ({ state, onDrug, onElectrical, onClose }: Props) => {
    const controller = useController();
    const { busy, error, submit } = useConfirm();
    const [mode, setMode] = useState<'MENU' | 'CPR' | 'NOTE'>('MENU');
    const [time, setTime] = useState<TimeChoice>({ kind: 'NOW' });
    const [note, setNote] = useState('');

    return (
        <Dialog title="Record event" onClose={onClose}>
            {mode === 'MENU' && (
                <>
                    <h3 className="text-sm font-bold">Medication</h3>
                    <div className="grid grid-cols-2 gap-2">
                        {MEDICATIONS.map((m) => (
                            <Button key={m.drug} onClick={() => onDrug(m.drug)}>
                                {m.name}
                            </Button>
                        ))}
                    </div>
                    <h3 className="text-sm font-bold">Intervention</h3>
                    <p className="text-muted text-sm">
                        For the delivery shown on the current card, use its own record button. These
                        are for late or separate deliveries.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <Button onClick={() => onElectrical('DEFIB')}>Separate DEFIB</Button>
                        <Button onClick={() => onElectrical('CARDIOVERT')}>
                            Separate CARDIOVERT
                        </Button>
                        {state.episode && (
                            <Button onClick={() => setMode('CPR')}>CPR started or resumed</Button>
                        )}
                        <Button onClick={() => setMode('NOTE')}>Note</Button>
                    </div>
                </>
            )}
            {mode === 'CPR' && (
                <>
                    <TimeField label="CPR started or resumed" value={time} onChange={setTime} />
                    <Button
                        tone="primary"
                        disabled={busy}
                        onClick={() =>
                            submit(
                                {
                                    kind: 'CPR',
                                    actualAt: resolveTime(time, controller.clock.now()),
                                },
                                onClose
                            )
                        }
                    >
                        Confirm CPR
                    </Button>
                </>
            )}
            {mode === 'NOTE' && (
                <>
                    <label className="text-sm font-semibold">
                        Note. Do not enter patient names or numbers.
                        <textarea
                            className="border-line mt-1 min-h-24 w-full rounded-xl border p-3 font-normal"
                            maxLength={500}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                        />
                    </label>
                    <Button
                        tone="primary"
                        disabled={busy || !note.trim()}
                        onClick={() => submit({ kind: 'NOTE', text: note }, onClose)}
                    >
                        Save note
                    </Button>
                </>
            )}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
        </Dialog>
    );
};
