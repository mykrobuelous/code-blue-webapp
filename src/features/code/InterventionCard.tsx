import { twMerge } from 'tailwind-merge';
import type { Recommendation } from '@/domain/types';
import { energyText } from '@/shared/labels';
import { Button } from '@/shared/ui/Button';

interface Props {
    rec: Recommendation;
    action: { label: string; onClick: () => void; disabled?: boolean } | null;
}

export const InterventionCard = ({ rec, action }: Props) => {
    const electrical = rec.interventionType === 'DEFIB' || rec.interventionType === 'CARDIOVERT';
    const energy = rec.energy && energyText(rec.energy);
    return (
        <section
            aria-label="Intervention"
            className={twMerge(
                'border-info/30 bg-info-tint text-info flex flex-col gap-1.5 rounded-2xl border p-3',
                electrical && 'border-urgent/40 bg-urgent-tint text-urgent-dark'
            )}
        >
            <div className="text-xs font-semibold tracking-wide">INTERVENTION</div>
            <div className="text-lg leading-tight font-extrabold break-words">
                {rec.title}
                {rec.attemptNumber && ` #${rec.attemptNumber}`}
            </div>
            {energy && (
                <div>
                    <div className="text-2xl leading-tight font-extrabold">{energy.value}</div>
                    <div className="text-xs font-semibold">{energy.note}</div>
                </div>
            )}
            {rec.sync && (
                <div className="w-fit rounded-md border border-current px-2 py-0.5 text-sm font-bold">
                    {rec.sync === 'SYNC_ON' ? 'SYNC ON' : 'SYNC OFF'}
                </div>
            )}
            <p className="text-navy text-sm">{rec.instruction}</p>
            {action && (
                <Button
                    tone={electrical ? 'urgent' : 'primary'}
                    className="mt-auto"
                    disabled={action.disabled}
                    onClick={action.onClick}
                >
                    {action.label}
                </Button>
            )}
        </section>
    );
};
