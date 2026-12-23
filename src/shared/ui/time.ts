import type { TimeChoice } from './TimeField';

export const durationMs = (minutes: string, seconds: string): number | null =>
    minutes === '' && seconds === ''
        ? null
        : (Number(minutes || 0) * 60 + Number(seconds || 0)) * 1000;

/** NaN when "earlier" was chosen without a value, which validation rejects. */
export const resolveTime = (choice: TimeChoice, now: number): number | null => {
    if (choice.kind === 'NOW') return now;
    if (choice.kind === 'UNKNOWN') return null;
    const ago = durationMs(choice.minutes, choice.seconds);
    return ago === null ? NaN : now - ago;
};
