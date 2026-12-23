import { useState } from 'react';
import { useConfirm, useController, useSession } from '@/application/context';
import { getMedication } from '@/domain/medications';
import type { Drug, InterventionType, MedicationAdvice, View } from '@/domain/types';
import { CausesDialog } from '@/features/causes/CausesDialog';
import { formatDuration } from '@/shared/format';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import { AssessmentPanel } from './AssessmentPanel';
import type { Draft } from './draft';
import { DrugDialog } from './dialogs/DrugDialog';
import { ElectricalDialog } from './dialogs/ElectricalDialog';
import {
    DoseReviewDialog,
    EndDialog,
    PreparationDialog,
    RearrestReviewDialog,
    RoscDialog,
} from './dialogs/FlowDialogs';
import { RecordEventDialog } from './dialogs/RecordEventDialog';
import { InterventionCard } from './InterventionCard';
import { MedicationCard } from './MedicationCard';
import { SafetyPanel } from './SafetyPanel';
import { TreatmentSummary } from './TreatmentSummary';

type Open =
    | { kind: 'ELECTRICAL'; device: 'DEFIB' | 'CARDIOVERT'; separate: boolean }
    | { kind: 'DRUG'; drug: Drug; advice: MedicationAdvice | null }
    | { kind: 'PREPARATION'; advice: MedicationAdvice }
    | { kind: 'DOSE_REVIEW'; advice: MedicationAdvice }
    | { kind: 'MENU' | 'CAUSES' | 'ROSC' | 'END' | 'REARREST_REVIEW' };

interface Props {
    view: View | null;
    now: number;
    draft: Draft;
    onDraft: (draft: Draft) => void;
    onNewCode: () => void;
}

const EMPTY_MEDS: Partial<Record<InterventionType, string>> = {
    ASSESS: 'Shown after a confirmed assessment.',
    REASSESS: 'Shown after a new assessment.',
    CONFIRM_ROSC: 'On hold until ROSC or a new assessment is confirmed.',
    POST_ARREST: 'Routine arrest prompts are off.',
    HISTORY_ONLY: 'Session ended.',
    SPECIALIST_HANDOFF: 'No adult dose is shown.',
};

export const CodeScreen = ({ view, now, draft, onDraft, onNewCode }: Props) => {
    const controller = useController();
    const { state, clockQuality } = useSession();
    const quick = useConfirm();
    const [open, setOpen] = useState<Open | null>(null);
    const close = () => setOpen(null);

    const rec = view?.recommendation;
    const action = (() => {
        if (!rec || !state) return null;
        switch (rec.interventionType) {
            case 'DEFIB':
            case 'CARDIOVERT': {
                const device = rec.interventionType;
                return {
                    label: 'Record delivery',
                    onClick: () => setOpen({ kind: 'ELECTRICAL', device, separate: false }),
                };
            }
            case 'CONFIRM_ROSC':
                return { label: 'Confirm ROSC', onClick: () => setOpen({ kind: 'ROSC' }) };
            case 'POST_ARREST':
                return {
                    label: 'Record re-arrest',
                    disabled: quick.busy,
                    onClick: () =>
                        void quick.submit({ kind: 'REARREST', actualAt: controller.clock.now() }),
                };
            case 'HISTORY_ONLY':
                return { label: 'New code', onClick: onNewCode };
            default:
                return state.episode && view.clocks.rhythm.state === 'NOT_STARTED'
                    ? {
                          label: 'Record CPR started',
                          disabled: quick.busy,
                          onClick: () =>
                              void quick.submit({ kind: 'CPR', actualAt: controller.clock.now() }),
                      }
                    : null;
        }
    })();
    const running =
        state?.phase === 'ENDED' ? [] : (state?.infusions.filter((i) => !i.stopped) ?? []);
    const live = state !== null && state.phase !== 'ENDED';

    return (
        <div className="flex flex-col gap-2">
            {state?.episode?.review === 'PENDING' && (
                <Notice tone="warn">
                    <strong>Re-arrest.</strong> Earlier doses are kept. Routine drug prompts wait
                    for your review.
                    <Button
                        className="mt-2 w-full"
                        onClick={() => setOpen({ kind: 'REARREST_REVIEW' })}
                    >
                        Review earlier treatment
                    </Button>
                </Notice>
            )}

            {state?.phase !== 'ENDED' && (
                <AssessmentPanel
                    state={state}
                    now={now}
                    draft={draft}
                    onDraft={onDraft}
                    early={view?.clocks.rhythm.state === 'RUNNING'}
                />
            )}

            {rec && state ? (
                <>
                    <h2 className="text-sm font-bold">2. Current action</h2>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(9.25rem,1fr))] gap-2">
                        <InterventionCard rec={rec} action={action} />
                        <MedicationCard
                            meds={rec.medications}
                            emptyText={
                                EMPTY_MEDS[rec.interventionType] ??
                                'No routine drug for this rhythm.'
                            }
                            onRecord={(advice) =>
                                setOpen({ kind: 'DRUG', drug: advice.drug, advice })
                            }
                            onPreparation={(advice) => setOpen({ kind: 'PREPARATION', advice })}
                            onReviewDose={(advice) => setOpen({ kind: 'DOSE_REVIEW', advice })}
                        />
                    </div>
                    {quick.error && (
                        <Notice tone="urgent" alert>
                            {quick.error.message}
                        </Notice>
                    )}
                    <SafetyPanel rec={rec} />
                    {running.map((i) => (
                        <Notice key={i.eventId} tone="info">
                            <strong>{getMedication(i.drug).name} infusion running</strong>
                            {i.rate !== null && `, ${i.rate} mcg per min`}
                            {i.dose !== null && `, ${i.dose} ${i.unit}`}
                            {i.startedAt !== null &&
                                clockQuality === 'MONOTONIC_OK' &&
                                `, ${formatDuration(now - i.startedAt)}`}
                            <span className="mt-2 grid grid-cols-2 gap-2">
                                {[true, false].map((completed) => (
                                    <Button
                                        key={String(completed)}
                                        disabled={quick.busy}
                                        onClick={() =>
                                            void quick.submit({
                                                kind: 'INFUSION_STOP',
                                                infusionId: i.eventId,
                                                completed,
                                                actualAt: controller.clock.now(),
                                            })
                                        }
                                    >
                                        {completed ? 'Record completed' : 'Record stopped early'}
                                    </Button>
                                ))}
                            </span>
                        </Notice>
                    ))}
                    <TreatmentSummary state={state} counts={view.counts} />
                    {live && (
                        <div className="grid grid-cols-2 gap-2">
                            <Button onClick={() => setOpen({ kind: 'MENU' })}>Record event</Button>
                            <Button onClick={() => setOpen({ kind: 'CAUSES' })}>
                                Reversible causes
                                {state.causes.length > 0 && ` (${state.causes.length})`}
                            </Button>
                            {state.episode && (
                                <Button
                                    className="border-ok text-ok"
                                    onClick={() => setOpen({ kind: 'ROSC' })}
                                >
                                    Confirm ROSC
                                </Button>
                            )}
                            <Button onClick={() => setOpen({ kind: 'END' })}>End simulation</Button>
                        </div>
                    )}
                </>
            ) : (
                <Notice tone="info">
                    Select pulse and rhythm, then confirm. The session clock starts with the first
                    confirmed assessment. No sign-in is needed.
                </Notice>
            )}

            {open?.kind === 'ELECTRICAL' && state && (
                <ElectricalDialog
                    device={open.device}
                    rec={open.separate ? null : rec!}
                    assessmentId={state.assessment?.id ?? null}
                    inArrest={state.episode !== null}
                    onClose={close}
                />
            )}
            {open?.kind === 'DRUG' && (
                <DrugDialog drug={open.drug} advice={open.advice} onClose={close} />
            )}
            {open?.kind === 'PREPARATION' && state && (
                <PreparationDialog
                    advice={open.advice}
                    stockProfileId={state.stockProfileId}
                    onClose={close}
                />
            )}
            {open?.kind === 'DOSE_REVIEW' && state && (
                <DoseReviewDialog advice={open.advice} state={state} onClose={close} />
            )}
            {open?.kind === 'REARREST_REVIEW' && state && view && (
                <RearrestReviewDialog
                    state={state}
                    counts={view.counts}
                    now={now}
                    onClose={close}
                />
            )}
            {open?.kind === 'MENU' && state && (
                <RecordEventDialog
                    state={state}
                    onDrug={(drug) =>
                        setOpen({
                            kind: 'DRUG',
                            drug,
                            advice: rec?.medications.find((m) => m.drug === drug) ?? null,
                        })
                    }
                    onElectrical={(device) =>
                        setOpen({ kind: 'ELECTRICAL', device, separate: true })
                    }
                    onClose={close}
                />
            )}
            {open?.kind === 'CAUSES' && state && view && (
                <CausesDialog state={state} cards={view.causeCards} onClose={close} />
            )}
            {open?.kind === 'ROSC' && <RoscDialog onClose={close} />}
            {open?.kind === 'END' && <EndDialog thenNew={false} onClose={close} />}
        </div>
    );
};
