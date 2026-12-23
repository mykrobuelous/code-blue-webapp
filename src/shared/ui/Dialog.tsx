import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
    title: string;
    onClose: () => void;
    children: ReactNode;
}

/** Native modal dialog: focus trap, Escape and focus return come from the browser. */
export const Dialog = ({ title, onClose, children }: Props) => {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const el = ref.current;
        if (el && !el.open) el.showModal();
        return () => el?.close();
    }, []);
    return (
        <dialog
            ref={ref}
            aria-labelledby={titleId}
            onCancel={(e) => {
                e.preventDefault();
                onClose();
            }}
            className="text-navy backdrop:bg-navy/50 m-auto max-h-[92dvh] w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl bg-white p-4 shadow-xl"
        >
            <div className="mb-3 flex items-start justify-between gap-3">
                <h2 id={titleId} className="pt-2 text-lg font-bold">
                    {title}
                </h2>
                <button
                    type="button"
                    onClick={onClose}
                    className="text-muted hover:bg-surface min-h-12 min-w-12 rounded-xl px-3 text-sm font-semibold"
                >
                    Close
                </button>
            </div>
            <div className="flex flex-col gap-4">{children}</div>
        </dialog>
    );
};
