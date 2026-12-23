import type { CaseState, Counts } from '@/domain/types';
import { phaseLabel } from '@/shared/labels';

/** Every number is derived from confirmed events. */
export const TreatmentSummary = ({ state, counts }: { state: CaseState; counts: Counts }) => {
    const rows: [string, string][] = [
        ['Status', phaseLabel[state.phase]],
        ['Arrest episode', state.episodes.length ? `${state.episodes.length}` : 'None'],
        [
            'DEFIB, this arrest',
            `${counts.arrestDefibEpisode}${state.episodes.length > 1 ? ` (${counts.arrestDefibCase} in session)` : ''}`,
        ],
        ['CARDIOVERT', `${counts.cardiovertCase}`],
        [
            'Epi, this arrest',
            `${counts.epiArrestDosesEpisode} doses${state.episodes.length > 1 ? ` (${counts.epiArrestDosesCase} in session)` : ''}`,
        ],
        ['Epi arrest total', `${counts.epiArrestMgCase} mg`],
        ['Amio arrest total', `${counts.amioArrestMgCase} mg`],
    ];
    if (counts.pulseDefibCase) rows.push(['DEFIB with pulse', `${counts.pulseDefibCase}`]);
    if (counts.amioInfusionMgCase)
        rows.push(
            ['Amio with pulse', `${counts.amioInfusionMgCase} mg`],
            ['Amio, all exposure', `${counts.amioArrestMgCase + counts.amioInfusionMgCase} mg`]
        );
    if (counts.atropineMgCase) rows.push(['Atro total', `${counts.atropineMgCase} mg`]);
    if (counts.adenosineMgCase) rows.push(['Adenosine total', `${counts.adenosineMgCase} mg`]);
    return (
        <section
            aria-labelledby="summary-title"
            className="border-line rounded-2xl border bg-white p-3"
        >
            <h2 id="summary-title" className="mb-2 text-sm font-bold">
                Treatment history
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                {rows.map(([k, v]) => (
                    <div key={k} className="flex flex-col">
                        <dt className="text-muted text-xs">{k}</dt>
                        <dd className="font-bold tabular-nums">{v}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
};
