import { useEffect, useState } from 'react';
import { useCaseNow, useController, useSession } from '@/application/context';
import { useAlerts, useWakeLock } from '@/application/effects';
import { deriveView } from '@/domain/engine';
import { PROTOCOL } from '@/domain/profiles';
import { CodeScreen } from '@/features/code/CodeScreen';
import { EndDialog, ReconcileDialog } from '@/features/code/dialogs/FlowDialogs';
import { draftFrom, emptyDraft, type Draft } from '@/features/code/draft';
import { Timers } from '@/features/code/Timers';
import { LogScreen } from '@/features/log/LogScreen';
import { MedicationsScreen } from '@/features/medications/MedicationsScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Notice } from '@/shared/ui/Notice';

const TABS = [
    { id: 'code', label: 'Code' },
    { id: 'medications', label: 'Medications' },
    { id: 'log', label: 'Event log' },
    { id: 'settings', label: 'Settings' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const App = () => {
    const controller = useController();
    const session = useSession();
    const now = useCaseNow();
    const { state, settings, clockQuality, status } = session;
    const [tab, setTab] = useState<TabId>('code');
    /** Null follows the last confirmed assessment. */
    const [edited, setEdited] = useState<Draft | null>(null);
    const [dialog, setDialog] = useState<'NEW' | 'RECONCILE' | null>(null);

    // `now` is passed in so the view is recomputed on every clock update.
    const view = state ? deriveView(state, now, clockQuality) : null;
    const active = state !== null && state.phase !== 'ENDED';
    const draft = edited ?? (state?.assessment ? draftFrom(state.assessment.input) : emptyDraft());

    useAlerts(view?.clocks, settings);
    useWakeLock(active && settings.keepAwake);
    useEffect(() => {
        document.documentElement.dataset.largeText = String(settings.largeText);
    }, [settings.largeText]);
    useEffect(() => {
        // Braces matter: newer browsers return a Promise, which is not a cleanup function.
        window.scrollTo(0, 0);
    }, [tab]);

    const newCode = () => {
        if (active) return setDialog('NEW');
        controller.clearEnded();
        setEdited(null);
        setTab('code');
    };

    return (
        <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
            <header className="border-line bg-surface sticky top-0 z-10 flex flex-col gap-1.5 border-b px-3 py-1.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <p className="text-xl leading-tight font-bold">Code Leader</p>
                        <div className="flex flex-wrap items-center gap-x-2">
                            <p className="bg-navy rounded-md px-1.5 py-0.5 text-[0.6875rem] font-bold tracking-wide text-white">
                                SIMULATION ONLY
                            </p>
                            <p className="text-muted text-[0.6875rem]">
                                Protocol {PROTOCOL.version.split('/')[1]}, unapproved
                            </p>
                        </div>
                    </div>
                    <Button className="shrink-0" onClick={newCode}>
                        New code
                    </Button>
                </div>
                <Timers clocks={view?.clocks} />
                {active && clockQuality === 'RECONCILE' && (
                    <Notice tone="urgent" alert className="flex items-center justify-between gap-2">
                        <span>
                            <strong>Clock unreliable.</strong> Timed prompts are on hold.
                        </span>
                        <Button className="shrink-0" onClick={() => setDialog('RECONCILE')}>
                            Check clock
                        </Button>
                    </Notice>
                )}
                {session.saveFailed && (
                    <Notice tone="urgent" alert>
                        <strong>Last entry was NOT recorded.</strong> Continue treatment and use the
                        paper record. Try again, or{' '}
                        <button
                            type="button"
                            className="min-h-12 font-bold underline"
                            onClick={() => void controller.continueWithoutSaving()}
                        >
                            go on without saving
                        </button>
                        .
                    </Notice>
                )}
                {session.storage === 'MEMORY' && (
                    <Notice tone="warn">
                        <strong>Not saving.</strong> This record is lost when the page closes.
                    </Notice>
                )}
            </header>

            <main className="grow px-3 pt-1 pb-24">
                {status === 'LOADING' && <p role="status">Loading saved session.</p>}
                {status === 'STORAGE_FAILED' && (
                    <Notice tone="urgent" alert className="flex flex-col gap-3">
                        <strong>Saved data could not be opened.</strong>
                        <span>
                            Any stored session is left untouched. Use the paper record, or go on
                            without saving. Encrypted storage needs HTTPS or localhost.
                        </span>
                        <Button onClick={() => void controller.init()}>Try again</Button>
                        <Button onClick={() => void controller.continueWithoutSaving()}>
                            Go on without saving
                        </Button>
                    </Notice>
                )}
                <ErrorBoundary key={tab}>
                    {status === 'READY' && tab === 'code' && (
                        <CodeScreen
                            view={view}
                            now={now}
                            draft={draft}
                            onDraft={setEdited}
                            onNewCode={newCode}
                        />
                    )}
                    {status === 'READY' && tab === 'medications' && <MedicationsScreen />}
                    {status === 'READY' && tab === 'log' && <LogScreen />}
                    {status === 'READY' && tab === 'settings' && <SettingsScreen />}
                </ErrorBoundary>
            </main>

            <nav
                aria-label="Main"
                className="border-line fixed inset-x-0 bottom-0 z-10 border-t bg-white pb-[env(safe-area-inset-bottom)]"
            >
                <div className="mx-auto grid max-w-2xl grid-cols-4">
                    {TABS.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            aria-current={tab === t.id ? 'page' : undefined}
                            onClick={() => setTab(t.id)}
                            className={`min-h-14 border-t-4 px-1 text-xs font-semibold ${
                                tab === t.id
                                    ? 'border-info text-info'
                                    : 'text-muted border-transparent'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </nav>

            {dialog === 'NEW' && (
                <EndDialog
                    thenNew
                    onClose={() => {
                        setDialog(null);
                        if (!controller.getSnapshot().state) {
                            setEdited(null);
                            setTab('code');
                        }
                    }}
                />
            )}
            {dialog === 'RECONCILE' && <ReconcileDialog onClose={() => setDialog(null)} />}
        </div>
    );
};

export default App;
