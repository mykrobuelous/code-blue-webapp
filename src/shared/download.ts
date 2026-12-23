import type { ExportedSession } from '@/data/export';
import { toCsv, toJson } from '@/data/export';

/** Saves synthetic session data as a local file. Nothing is sent anywhere. */
export const downloadSessions = (
    sessions: ExportedSession[],
    format: 'json' | 'csv',
    now = Date.now()
) => {
    const text = format === 'json' ? toJson(sessions, now) : `\uFEFF${toCsv(sessions)}`;
    const type = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `acls-simulation-${new Date(now).toISOString().slice(0, 19).replaceAll(':', '')}.${format}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
