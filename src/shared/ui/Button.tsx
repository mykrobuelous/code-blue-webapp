import type { ButtonHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';

const TONES = {
    primary: 'bg-navy text-white hover:bg-navy-soft',
    urgent: 'bg-urgent text-white hover:bg-urgent-dark',
    med: 'bg-med text-white hover:bg-med-dark',
    success: 'bg-ok text-white hover:bg-ok-dark',
    plain: 'border border-line bg-white text-navy hover:bg-surface',
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONES };

export const Button = ({ tone = 'plain', className, type = 'button', ...rest }: Props) => (
    <button
        type={type}
        className={twMerge(
            'min-h-12 rounded-xl px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50',
            TONES[tone],
            className
        )}
        {...rest}
    />
);
