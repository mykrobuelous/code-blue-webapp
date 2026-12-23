import { twMerge } from 'tailwind-merge';
import type { Clocks } from '@/domain/types';
import { formatCountdown, formatDuration } from '@/shared/format';

const Tile = ({
    label,
    value,
    note,
    due,
}: {
    label: string;
    value: string;
    note?: string;
    due?: boolean;
}) => (
    <div
        className={twMerge(
            'border-line rounded-xl border bg-white px-2 py-1.5',
            due && 'border-urgent bg-urgent-tint border-2'
        )}
    >
        <div className="text-muted text-[0.6875rem] font-semibold tracking-wide uppercase">
            {label}
        </div>
        <div
            className={twMerge(
                'text-info text-xl leading-tight font-bold tabular-nums',
                due && 'text-urgent-dark',
                value.length > 6 && 'text-sm leading-7'
            )}
        >
            {value}
        </div>
        <div className="text-muted min-h-4 text-[0.6875rem] leading-4 tabular-nums">{note}</div>
    </div>
);

const rhythmTile = (r: Clocks['rhythm'] | undefined) => {
    switch (r?.state) {
        case 'RUNNING':
            return { value: formatCountdown(r.remainingMs) };
        case 'DUE':
            return { value: 'DUE', due: true, note: `Over by ${formatDuration(r.overdueMs)}` };
        case 'NOT_STARTED':
            return { value: 'No CPR time', note: 'Record CPR' };
        case 'UNRELIABLE':
            return { value: 'Uncertain', note: 'Check clock' };
        default:
            return { value: 'Not running' };
    }
};

const epiTile = (e: Clocks['epi'] | undefined) => {
    switch (e?.state) {
        case 'RUNNING':
            return { value: formatCountdown(e.remainingMs) };
        case 'DUE':
            return {
                value: 'DUE',
                due: true,
                note: e.overdueMs > 0 ? `Over by ${formatDuration(e.overdueMs)}` : 'First dose',
            };
        case 'REVIEW':
            return { value: 'Review', note: 'See card' };
        case 'UNRELIABLE':
            return { value: 'Uncertain', note: 'Check clock' };
        default:
            return { value: 'Not due' };
    }
};

/** Three independent clocks. They only display; nothing is recorded from here. */
export const Timers = ({ clocks }: { clocks: Clocks | undefined }) => {
    const elapsed = clocks?.codeElapsedMs;
    const rhythm = rhythmTile(clocks?.rhythm);
    const epi = epiTile(clocks?.epi);
    return (
        <div role="group" aria-label="Timers" className="grid grid-cols-3 gap-1.5">
            <Tile
                label="Code time"
                value={
                    !clocks
                        ? '00:00'
                        : elapsed === null || elapsed === undefined
                          ? 'Uncertain'
                          : formatDuration(elapsed)
                }
                note={
                    clocks?.episodeElapsedMs != null
                        ? `Arrest ${formatDuration(clocks.episodeElapsedMs)}`
                        : undefined
                }
            />
            <Tile label="Rhythm check" {...rhythm} />
            <Tile label="Next Epi" {...epi} />
            <div role="status" className="sr-only">
                {rhythm.due && 'Rhythm check due. '}
                {epi.due && 'Epi due.'}
            </div>
        </div>
    );
};
