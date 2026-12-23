import { useId } from 'react';
import { twMerge } from 'tailwind-merge';

interface Props<T extends string> {
    label: string;
    hideLabel?: boolean;
    options: { value: T; label: string }[];
    value: T | null;
    onChange: (value: T) => void;
    columns?: 2 | 3 | 4;
    tone?: 'urgent' | 'info';
}

const COLUMNS = {
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    // Narrow columns fold back to fewer when text is enlarged.
    4: 'grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))]',
};

/** Large toggle buttons. The selected one has a check mark as well as a color. */
export const Choice = <T extends string>({
    label,
    hideLabel,
    options,
    value,
    onChange,
    columns = 3,
    tone = 'info',
}: Props<T>) => {
    const id = useId();
    return (
        <div role="group" aria-labelledby={id}>
            <div id={id} className={hideLabel ? 'sr-only' : 'mb-1 text-sm font-semibold'}>
                {label}
            </div>
            <div className={twMerge('grid gap-1.5', COLUMNS[columns])}>
                {options.map((o) => {
                    const selected = o.value === value;
                    return (
                        <button
                            key={o.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onChange(o.value)}
                            className={twMerge(
                                'border-line hover:bg-surface min-h-12 rounded-xl border bg-white px-1 py-1 text-sm leading-tight font-medium',
                                selected &&
                                    (tone === 'urgent'
                                        ? 'border-urgent bg-urgent hover:bg-urgent font-bold text-white'
                                        : 'border-info bg-info hover:bg-info font-bold text-white')
                            )}
                        >
                            {selected && <span aria-hidden="true">✓ </span>}
                            {o.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
