import type { MedicationOrder } from '@/domain/medications';
import { Notice } from '@/shared/ui/Notice';

interface Props {
    order: MedicationOrder;
    showExamples: boolean;
}

export const OrderDetails = ({ order: o, showExamples }: Props) => {
    const visible = showExamples && !o.disabled;
    const rows: [string, string][] = [
        ['Eligibility', o.eligibility],
        ...(visible
            ? ([
                  ['Stock example', o.stock],
                  ['Drug volume', o.drugVolume],
                  ['Diluent', o.diluent],
                  ['Final volume', o.finalVolume],
                  ['Rate', o.rate],
              ] as [string, string][])
            : []),
        ['Route', o.route],
        ['Repeat', o.repeat],
        ['Maximum', o.maximum],
        [
            'Contraindications',
            o.contraindications.length
                ? o.contraindications.join('. ')
                : 'None listed in the specification',
        ],
        ...o.warnings.map((w): [string, string] => ['Warning', w]),
        ['Source', o.source],
        ['Approval', 'Not approved. Simulation only.'],
    ];
    return (
        <div className="flex flex-col gap-3">
            <p className="text-lg leading-snug font-bold">{o.order}</p>
            <Notice tone="warn">
                <strong>Preparation not verified.</strong>{' '}
                {visible
                    ? 'Example values for simulation only. Use the approved pharmacy reference.'
                    : 'Pharmacy protocol required. No example is shown.'}
            </Notice>
            <dl className="grid gap-2 text-sm">
                {rows.map(([k, v], i) => (
                    <div key={`${k}${i}`} className="grid grid-cols-[7.5rem_1fr] gap-2">
                        <dt className="text-muted">{k}</dt>
                        <dd className="font-medium">{v}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
};
