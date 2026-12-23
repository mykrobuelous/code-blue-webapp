/** 65_000 becomes "01:05". Hours appear only when needed. */
export const formatDuration = (ms: number): string => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
};

/** Countdowns round up so 00:00 is never shown early. */
export const formatCountdown = (ms: number): string => formatDuration(Math.ceil(ms / 1000) * 1000);

export const formatClockTime = (ms: number): string =>
    new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const formatDateTime = (ms: number): string =>
    new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
