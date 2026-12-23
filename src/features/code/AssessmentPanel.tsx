import { useConfirm, useController, useSession } from '@/application/context';
import type {
    AssessmentInput,
    BradySubtype,
    CaseState,
    SafetyFlag,
    TriState,
} from '@/domain/types';
import { formatDuration } from '@/shared/format';
import { bradyLabel, circulationLabel, rhythmLabel } from '@/shared/labels';
import { Button } from '@/shared/ui/Button';
import { Choice } from '@/shared/ui/Choice';
import { Notice } from '@/shared/ui/Notice';
import {
    relevantQuestions,
    rhythmOptions,
    selectCirculation,
    selectRhythm,
    type Draft,
} from './draft';

const FLAG_QUESTION: Record<SafetyFlag, string> = {
    asthma: 'Asthma or bronchospasm?',
    avBlock: 'Significant AV block?',
    transplant: 'Heart transplant?',
    centralIv: 'Central IV access?',
    preexcitation: 'Pre-excitation?',
    qtRisk: 'Long QT or QT risk?',
    drugToxicity: 'Suspected drug toxicity?',
};
const YES_NO: { value: TriState; label: string }[] = [
    { value: 'YES', label: 'Yes' },
    { value: 'NO', label: 'No' },
    { value: 'UNKNOWN', label: 'Unknown' },
];
const SUBTYPES: Record<'BRADY' | 'AV_BLOCK', BradySubtype[]> = {
    BRADY: ['SINUS', 'JUNCTIONAL', 'AF_SLOW', 'VENT_ESCAPE', 'OTHER', 'UNKNOWN'],
    AV_BLOCK: ['MOBITZ_I', 'MOBITZ_II', 'COMPLETE_BLOCK', 'OTHER', 'UNKNOWN'],
};

interface Props {
    state: CaseState | null;
    now: number;
    draft: Draft;
    onDraft: (draft: Draft) => void;
    /** Rhythm clock is still running, so this would be an early check. */
    early: boolean;
}

export const AssessmentPanel = ({ state, now, draft, onDraft, early }: Props) => {
    const controller = useController();
    const { clockQuality } = useSession();
    const { busy, error, submit } = useConfirm();
    const q = relevantQuestions(draft);
    const { input } = draft;
    const set = (change: Partial<AssessmentInput>) =>
        onDraft({ ...draft, input: { ...input, ...change } });

    const last = state?.assessment ?? null;
    const differs =
        !last ||
        JSON.stringify({ ...last.input, newTachySequence: false }) !==
            JSON.stringify({ ...input, newTachySequence: false });
    const outOfScope = input.scope === 'OUT_OF_SCOPE';
    const ready = outOfScope || (draft.circulation !== null && draft.option !== null);
    const atropineGiven = state?.doses.some((d) => d.drug === 'ATROPINE') ?? false;
    const sameTachy =
        draft.circulation === 'PRESENT' &&
        state !== null &&
        state.tachyRhythm === input.rhythm &&
        state.electrical.some(
            (e) => e.kind === 'CARDIOVERT' && e.tachySequence === state.tachySequence
        );

    const confirm = () =>
        submit(
            {
                kind: 'ASSESS',
                input,
                actualAt: controller.clock.now(),
                cprInProgress: false,
                reason: early ? 'Early check on clinician decision' : undefined,
            },
            () => onDraft({ ...draft, input: { ...input, newTachySequence: false } })
        );

    const label = !state
        ? 'Start session and confirm'
        : state.phase === 'ROSC' && draft.circulation === 'ABSENT'
          ? 'Confirm re-arrest'
          : last && !differs
            ? 'Confirm same rhythm again'
            : 'Confirm assessment';

    return (
        <section aria-labelledby="assess-title" className="flex flex-col gap-1.5">
            <div className="-mb-2 flex items-center justify-between gap-2">
                <h2 id="assess-title" className="text-sm font-bold">
                    1. Select patient condition
                </h2>
                <button
                    type="button"
                    aria-pressed={!outOfScope}
                    onClick={() => set({ scope: outOfScope ? 'ADULT' : 'OUT_OF_SCOPE' })}
                    className="text-info min-h-12 rounded-xl px-2 text-sm font-semibold underline"
                >
                    {outOfScope ? 'Not an adult' : '✓ Adult'}
                </button>
            </div>

            {!outOfScope && (
                <>
                    <Choice
                        label="Circulation"
                        hideLabel
                        tone={draft.circulation === 'ABSENT' ? 'urgent' : 'info'}
                        value={draft.circulation}
                        options={(['ABSENT', 'PRESENT', 'UNCERTAIN'] as const).map((c) => ({
                            value: c,
                            label: circulationLabel[c],
                        }))}
                        onChange={(c) => onDraft(selectCirculation(draft, c))}
                    />
                    {draft.circulation && (
                        <Choice
                            label="Rhythm"
                            hideLabel
                            columns={4}
                            tone={draft.circulation === 'ABSENT' ? 'urgent' : 'info'}
                            value={draft.option}
                            options={rhythmOptions(draft.circulation)}
                            onChange={(r) => onDraft(selectRhythm(draft, r))}
                        />
                    )}
                    {q.arrestCriteria && (
                        <>
                            <Notice tone="warn">
                                No definite central pulse within 10 seconds, unresponsive and not
                                breathing normally: start CPR. Heart sounds alone do not count.
                            </Notice>
                            <Choice
                                label="Response"
                                value={input.responsiveness}
                                options={[
                                    { value: 'UNRESPONSIVE', label: 'Unresponsive' },
                                    { value: 'RESPONSIVE', label: 'Responsive' },
                                    { value: 'UNKNOWN', label: 'Unknown' },
                                ]}
                                onChange={(responsiveness) => set({ responsiveness })}
                            />
                            <Choice
                                label="Breathing"
                                value={input.breathing}
                                options={[
                                    { value: 'ABNORMAL', label: 'Absent or abnormal' },
                                    { value: 'NORMAL', label: 'Normal' },
                                    { value: 'UNKNOWN', label: 'Unknown' },
                                ]}
                                onChange={(breathing) => set({ breathing })}
                            />
                        </>
                    )}
                    {q.sustained && (
                        <Choice
                            label="Still present now (sustained)?"
                            tone="urgent"
                            value={input.sustained}
                            options={YES_NO}
                            onChange={(sustained) => set({ sustained })}
                        />
                    )}
                    {q.stability && (
                        <Choice
                            label="Is the rhythm compromising perfusion?"
                            value={input.stability}
                            options={[
                                { value: 'UNSTABLE', label: 'Yes, unstable' },
                                { value: 'STABLE', label: 'No, stable' },
                                { value: 'UNKNOWN', label: 'Unknown' },
                            ]}
                            onChange={(stability) => set({ stability })}
                        />
                    )}
                    {q.subtype && (
                        <Choice
                            label="Type"
                            value={input.bradySubtype}
                            options={SUBTYPES[q.subtype].map((v) => ({
                                value: v,
                                label: bradyLabel[v],
                            }))}
                            onChange={(bradySubtype) => set({ bradySubtype })}
                        />
                    )}
                    {q.regular && (
                        <Choice
                            label="Regular rhythm?"
                            value={input.regular}
                            options={YES_NO}
                            onChange={(regular) => set({ regular })}
                        />
                    )}
                    {q.vagal && (
                        <Choice
                            label="Vagal maneuvers"
                            columns={2}
                            value={input.vagal}
                            options={[
                                { value: 'UNSUCCESSFUL', label: 'Unsuccessful' },
                                { value: 'INAPPROPRIATE', label: 'Not appropriate' },
                                { value: 'NOT_DONE', label: 'Not done yet' },
                                { value: 'UNKNOWN', label: 'Unknown' },
                            ]}
                            onChange={(vagal) => set({ vagal })}
                        />
                    )}
                    {q.qt && (
                        <Choice
                            label="QT before this rhythm (do not delay DEFIB)"
                            value={input.qt}
                            options={[
                                { value: 'LONG', label: 'Long' },
                                { value: 'NORMAL', label: 'Normal' },
                                { value: 'UNKNOWN', label: 'Unknown' },
                            ]}
                            onChange={(qt) => set({ qt })}
                        />
                    )}
                    {q.flags.length > 1 && (
                        <Button
                            onClick={() =>
                                set({
                                    flags: {
                                        ...input.flags,
                                        ...Object.fromEntries(q.flags.map((f) => [f, 'NO'])),
                                    },
                                })
                            }
                        >
                            Checked: No to all {q.flags.length} safety questions
                        </Button>
                    )}
                    {q.flags.map((f) => (
                        <Choice
                            key={f}
                            label={FLAG_QUESTION[f]}
                            value={input.flags[f]}
                            options={YES_NO}
                            onChange={(v) => set({ flags: { ...input.flags, [f]: v } })}
                        />
                    ))}
                    {q.subtype && atropineGiven && (
                        <Choice
                            label="Is Atro ineffective?"
                            value={input.atropineIneffective}
                            options={YES_NO}
                            onChange={(atropineIneffective) => set({ atropineIneffective })}
                        />
                    )}
                    {sameTachy && (
                        <label className="flex min-h-12 items-center gap-3 text-sm">
                            <input
                                type="checkbox"
                                className="size-6"
                                checked={input.newTachySequence}
                                onChange={(e) => set({ newTachySequence: e.target.checked })}
                            />
                            The earlier tachycardia resolved. This is a new one.
                        </label>
                    )}
                </>
            )}

            <Button tone="primary" disabled={!ready || busy} onClick={confirm}>
                {label}
            </Button>
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <p className="text-muted text-sm">
                {last ? (
                    <>
                        Last confirmed: {circulationLabel[last.input.circulation]},{' '}
                        {rhythmLabel(last.input)}
                        {last.observedAt !== null &&
                            state?.phase !== 'ENDED' &&
                            clockQuality === 'MONOTONIC_OK' &&
                            `, ${formatDuration(now - last.observedAt)} ago`}
                        .{differs && ready && ' Your selection is not confirmed yet.'}
                    </>
                ) : (
                    'Nothing confirmed yet. Selections alone change nothing.'
                )}
            </p>
        </section>
    );
};
