import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

const TONES = {
    info: 'border-info/30 bg-info-tint text-info',
    urgent: 'border-urgent/40 bg-urgent-tint text-urgent-dark',
    warn: 'border-med/40 bg-med-tint text-med-dark',
    ok: 'border-ok/40 bg-ok-tint text-ok-dark',
} as const;

interface Props {
    tone: keyof typeof TONES;
    children: ReactNode;
    /** Announce to screen readers at once. */
    alert?: boolean;
    className?: string;
}

export const Notice = ({ tone, children, alert, className }: Props) => (
    <div
        role={alert ? 'alert' : undefined}
        className={twMerge('rounded-xl border px-3 py-2 text-sm', TONES[tone], className)}
    >
        {children}
    </div>
);
