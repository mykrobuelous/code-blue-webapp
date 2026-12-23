import type { CaseEvent } from '@/domain/types';
import type { ProfileSnapshot } from './repository';

export interface ExportedSession {
    ledger: CaseEvent[];
    profiles: ProfileSnapshot | null;
}

const NOTICE = 'SIMULATION ONLY. Synthetic data. Not approved for clinical use.';

export const toJson = (sessions: ExportedSession[], exportedAt: number): string =>
    JSON.stringify(
        {
            format: 'acls-code-leader-export',
            formatVersion: 1,
            notice: NOTICE,
            exportedAt: new Date(exportedAt).toISOString(),
            sessions: sessions.map(({ ledger, profiles }) => ({
                caseId: ledger[0]?.caseId ?? null,
                protocolVersion: ledger[0]?.profileVersion ?? null,
                profiles,
                events: ledger,
            })),
        },
        null,
        2
    );

/** Quotes a cell and stops spreadsheet apps from running it as a formula. */
const cell = (value: unknown): string => {
    let text = value === null || value === undefined ? '' : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const COLUMNS = [
    'notice',
    'caseId',
    'seq',
    'eventId',
    'episodeId',
    'type',
    'actualAt',
    'recordedAt',
    'timeCertain',
    'drug',
    'dose',
    'unit',
    'rate',
    'rateUnit',
    'route',
    'joules',
    'mode',
    'offPlan',
    'assessmentId',
    'correctionOf',
    'reason',
    'protocolVersion',
    'details',
];

export const toCsv = (sessions: ExportedSession[]): string => {
    const iso = (t: number | null) => (t === null ? 'UNKNOWN' : new Date(t).toISOString());
    const rows = sessions.flatMap(({ ledger }) =>
        ledger.map((e) => {
            const p = e.payload as Record<string, unknown> & { plan?: { offPlan: boolean } };
            return [
                NOTICE,
                e.caseId,
                e.seq,
                e.id,
                e.episodeId,
                e.type,
                iso(e.actualAt),
                iso(e.recordedAt),
                e.timeCertain,
                p.drug,
                p.dose,
                p.unit,
                p.rate,
                p.rateUnit,
                p.route,
                p.joules,
                p.mode,
                p.plan?.offPlan,
                e.assessmentId,
                e.correctionOf,
                e.reason,
                e.profileVersion,
                JSON.stringify(e.payload),
            ];
        })
    );
    return [COLUMNS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
};
