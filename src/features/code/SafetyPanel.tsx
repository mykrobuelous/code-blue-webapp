import type { Recommendation } from '@/domain/types';
import { getMedication } from '@/domain/medications';

/** Warnings stay visible. The rule trace opens on demand. */
export const SafetyPanel = ({ rec }: { rec: Recommendation }) => (
    <section aria-label="Safety and reason" className="border-line rounded-2xl border bg-white p-3">
        {rec.warnings.length > 0 && (
            <ul className="mb-1 list-disc pl-5 text-sm font-medium">
                {rec.warnings.map((w) => (
                    <li key={w}>{w}</li>
                ))}
            </ul>
        )}
        <details>
            <summary className="text-info flex min-h-12 cursor-pointer items-center text-sm font-semibold">
                Why this is shown
            </summary>
            <dl className="grid gap-2 pb-1 text-sm">
                <div>
                    <dt className="font-semibold">Reason</dt>
                    <dd>{rec.reason}</dd>
                </div>
                {rec.requiredConfirmations.length > 0 && (
                    <div>
                        <dt className="font-semibold">Confirm first</dt>
                        <dd>{rec.requiredConfirmations.join('. ')}.</dd>
                    </div>
                )}
                <div>
                    <dt className="font-semibold">Next</dt>
                    <dd>{rec.followUp}</dd>
                </div>
                {rec.medications.map((m) => (
                    <div key={m.drug}>
                        <dt className="font-semibold">{getMedication(m.drug).name}</dt>
                        <dd>
                            {m.reason} Rule {m.ruleId}.
                        </dd>
                    </div>
                ))}
                <div>
                    <dt className="font-semibold">Source</dt>
                    <dd>
                        Rule {rec.sourceRuleId}. Protocol{' '}
                        {rec.protocolVersion.replace('/', ' version ')}. Not clinically approved.
                    </dd>
                </div>
            </dl>
        </details>
    </section>
);
