import { useConfirm } from '@/application/context';
import { CAUSES } from '@/domain/engine';
import type { CaseState, CauseCard, CauseEvidence, CauseId } from '@/domain/types';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';

interface Props {
    state: CaseState;
    cards: CauseCard[];
    onClose: () => void;
}

const NEXT: Record<'NONE' | 'SUSPECTED' | 'CONFIRMED', CauseEvidence> = {
    NONE: 'SUSPECTED',
    SUSPECTED: 'CONFIRMED',
    CONFIRMED: 'CLEARED',
};
const STATUS = { NONE: 'Not selected', SUSPECTED: 'Suspected', CONFIRMED: 'Confirmed' } as const;

export const CausesDialog = ({ state, cards, onClose }: Props) => {
    const { busy, error, submit } = useConfirm();
    const statusOf = (id: CauseId) => state.causes.find((c) => c.cause === id)?.evidence ?? 'NONE';
    return (
        <Dialog title="Reversible causes" onClose={onClose}>
            <p className="text-muted text-sm">
                Clinician selected only. The app never suggests a cause from rhythm, time or drugs.
                Tap to move between not selected, suspected and confirmed.
            </p>
            {(['H', 'T'] as const).map((group) => (
                <div key={group}>
                    <h3 className="mb-1 text-sm font-bold">5 {group}s</h3>
                    <div className="grid grid-cols-2 gap-2">
                        {CAUSES.filter((c) => c.group === group).map((c) => {
                            const status = statusOf(c.id);
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    disabled={busy || state.phase === 'ENDED'}
                                    onClick={() =>
                                        submit({
                                            kind: 'CAUSE',
                                            cause: c.id,
                                            evidence: NEXT[status],
                                        })
                                    }
                                    className={`min-h-14 rounded-xl border p-2 text-left text-sm ${
                                        status === 'NONE'
                                            ? 'border-line bg-white'
                                            : 'border-info bg-info-tint border-2'
                                    }`}
                                >
                                    <span className="block font-semibold">{c.name}</span>
                                    <span className="text-muted block text-xs">
                                        {STATUS[status]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
            {error && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            {cards.length > 0 && (
                <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-bold">References</h3>
                    <p className="text-sm font-semibold">
                        These do not replace CPR, indicated DEFIB or due Epi.
                    </p>
                    {cards.map((c) => (
                        <Notice key={c.id} tone={c.status === 'REFERENCE' ? 'info' : 'warn'}>
                            <strong className="block">{c.title}</strong>
                            <span className="block text-xs font-bold">
                                {c.status === 'REFERENCE'
                                    ? 'REFERENCE ONLY, NOT APPROVED'
                                    : 'DISABLED, NEEDS CLINICAL APPROVAL'}
                            </span>
                            <span className="text-navy">{c.guidance}</span>
                        </Notice>
                    ))}
                </div>
            )}
        </Dialog>
    );
};
