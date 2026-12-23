import { useEffect, useState } from 'react';
import { useController, useSession } from '@/application/context';
import type { SessionSummary } from '@/data/repository';
import { isCorrectable } from '@/domain/commands';
import { effectiveEvents } from '@/domain/replay';
import type { CaseEvent } from '@/domain/types';
import { downloadSessions } from '@/shared/download';
import { formatClockTime, formatDateTime, formatDuration } from '@/shared/format';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import { CorrectionDialog } from './CorrectionDialog';
import { describeEvent } from './describe';

const Tag = ({ children }: { children: string }) => (
    <span className="border-muted text-muted rounded-md border px-1.5 text-xs font-semibold">
        {children}
    </span>
);

const Timeline = ({
    ledger,
    onCorrect,
}: {
    ledger: CaseEvent[];
    onCorrect?: (event: CaseEvent) => void;
}) => {
    const { events, uncertainIds } = effectiveEvents(ledger);
    const current = new Map(events.map((e) => [e.id, e]));
    const start = events[0]?.actualAt ?? 0;
    return (
        <ol className="flex flex-col gap-2">
            {[...ledger].reverse().map((original) => {
                const e = current.get(original.id);
                const voided = !e;
                const shown = e ?? original;
                const changed =
                    !voided && JSON.stringify(e.payload) !== JSON.stringify(original.payload);
                const target = ledger.find((x) => x.id === original.correctionOf);
                const plan = 'plan' in shown.payload ? shown.payload.plan : undefined;
                return (
                    <li key={original.id} className="border-line rounded-xl border bg-white p-3">
                        <div className="flex items-start gap-3">
                            <span className="text-info w-14 shrink-0 pt-0.5 text-sm font-bold tabular-nums">
                                {shown.actualAt === null
                                    ? 'Time unknown'
                                    : formatDuration(shown.actualAt - start)}
                            </span>
                            <div className="min-w-0 grow text-sm">
                                <p className={voided ? 'line-through' : 'font-semibold'}>
                                    {describeEvent(shown)}
                                </p>
                                {changed && (
                                    <p className="text-muted">
                                        Originally: {describeEvent(original)}
                                    </p>
                                )}
                                {target && (
                                    <p className="text-muted">For: {describeEvent(target)}</p>
                                )}
                                {original.reason && (
                                    <p className="text-muted">Reason: {original.reason}</p>
                                )}
                                {plan?.detail && <p className="text-muted">{plan.detail}</p>}
                                <p className="text-muted text-xs">
                                    Recorded {formatClockTime(original.recordedAt)}
                                </p>
                                <div className="mt-1 flex flex-wrap gap-1">
                                    {voided && <Tag>Voided</Tag>}
                                    {changed && <Tag>Corrected</Tag>}
                                    {plan?.offPlan && <Tag>Outside suggestion</Tag>}
                                    {uncertainIds.includes(original.id) && (
                                        <Tag>Time uncertain</Tag>
                                    )}
                                </div>
                            </div>
                            {onCorrect && e && isCorrectable(e.type) && (
                                <button
                                    type="button"
                                    aria-label={`Correct: ${describeEvent(shown)}`}
                                    onClick={() => onCorrect(e)}
                                    className="text-info min-h-12 shrink-0 px-2 text-sm font-semibold underline"
                                >
                                    Correct
                                </button>
                            )}
                        </div>
                    </li>
                );
            })}
        </ol>
    );
};

export const LogScreen = () => {
    const controller = useController();
    const { ledger, state } = useSession();
    const [correcting, setCorrecting] = useState<CaseEvent | null>(null);
    const [past, setPast] = useState<SessionSummary[]>([]);
    const [opened, setOpened] = useState<{ id: string; ledger: CaseEvent[] } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let current = true;
        controller.listSessions().then(
            (list) => current && setPast(list),
            () => current && setFailed(true)
        );
        return () => {
            current = false;
        };
    }, [controller, ledger]);

    const others = past.filter((p) => p.caseId !== state?.caseId);
    const save = async (format: 'json' | 'csv', ids?: string[]) => {
        try {
            downloadSessions(await controller.exportData(ids), format);
        } catch {
            setFailed(true);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <h1 className="text-2xl font-bold">Event log</h1>
            {failed && (
                <Notice tone="urgent" alert>
                    Stored sessions could not be read.
                </Notice>
            )}
            {state ? (
                <>
                    <div className="grid grid-cols-2 gap-2">
                        <Button onClick={() => save('json', [state.caseId])}>Export JSON</Button>
                        <Button onClick={() => save('csv', [state.caseId])}>Export CSV</Button>
                    </div>
                    <Timeline ledger={ledger} onCorrect={setCorrecting} />
                </>
            ) : (
                <p className="text-muted text-sm">
                    No active session. Events appear here after the first confirmed assessment.
                </p>
            )}
            {others.length > 0 && (
                <section aria-labelledby="past-title" className="flex flex-col gap-2">
                    <h2 id="past-title" className="mt-2 font-bold">
                        Earlier simulations
                    </h2>
                    {others.map((p) => (
                        <div key={p.caseId} className="border-line rounded-xl border bg-white p-3">
                            <button
                                type="button"
                                aria-expanded={opened?.id === p.caseId}
                                className="min-h-12 w-full text-left text-sm font-semibold"
                                onClick={async () => {
                                    if (opened?.id === p.caseId) return setOpened(null);
                                    try {
                                        const [s] = await controller.exportData([p.caseId]);
                                        setOpened({ id: p.caseId, ledger: s.ledger });
                                    } catch {
                                        setFailed(true);
                                    }
                                }}
                            >
                                {formatDateTime(p.startedAt)}, {p.eventCount} events
                            </button>
                            {opened?.id === p.caseId && <Timeline ledger={opened.ledger} />}
                        </div>
                    ))}
                </section>
            )}
            {correcting && state && (
                <CorrectionDialog
                    event={correcting}
                    startedAt={state.startedAt}
                    onClose={() => setCorrecting(null)}
                />
            )}
        </div>
    );
};
