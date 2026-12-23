import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { Command } from '@/domain/commands';
import { newId } from '@/shared/id';
import type { SessionController, SubmitResult } from './session';

export const ControllerContext = createContext<SessionController | null>(null);

export const useController = (): SessionController => {
    const controller = useContext(ControllerContext);
    if (!controller) throw new Error('ControllerContext is missing.');
    return controller;
};

export const useSession = () => {
    const controller = useController();
    return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
};

/**
 * Case time for rendering. Always recomputed from the clock, never counted up,
 * so skipped timer ticks in the background cannot cause drift.
 */
export const useCaseNow = (): number => {
    const controller = useController();
    const [now, setNow] = useState(() => controller.clock.now());
    useEffect(() => {
        const update = () => {
            controller.tick();
            setNow(controller.clock.now());
        };
        const timer = setInterval(update, 250);
        document.addEventListener('visibilitychange', update);
        const unsubscribe = controller.subscribe(() => setNow(controller.clock.now()));
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', update);
            unsubscribe();
        };
    }, [controller]);
    return now;
};

/**
 * One confirmation. The request ID is fixed while the form is open, so repeated taps
 * are the same request and can only be recorded once.
 */
export const useConfirm = () => {
    const controller = useController();
    const [requestId, setRequestId] = useState(newId);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<Extract<SubmitResult, { ok: false }> | null>(null);

    const run = async (work: (id: string) => Promise<SubmitResult>, onDone?: () => void) => {
        setBusy(true);
        const result = await work(requestId);
        setBusy(false);
        if (result.ok) {
            setError(null);
            setRequestId(newId());
            onDone?.();
        } else setError(result);
    };
    const submit = (command: Command, onDone?: () => void) =>
        run((id) => controller.submit(id, command), onDone);

    return { busy, error, submit, run };
};
