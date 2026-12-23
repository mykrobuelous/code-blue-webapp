import { useState } from 'react';
import { useSession } from '@/application/context';
import { MEDICATIONS } from '@/domain/medications';
import { getStockProfile } from '@/domain/profiles';
import { OrderDetails } from './OrderDetails';

export const MedicationsScreen = () => {
    const { state, settings } = useSession();
    const [query, setQuery] = useState('');
    const stock = getStockProfile(state?.stockProfileId ?? settings.stockProfileId);
    const words = query.trim().toLowerCase();
    const found = MEDICATIONS.filter((m) =>
        `${m.name} ${m.shortName} ${m.indication} ${m.orders.map((o) => o.context).join(' ')}`
            .toLowerCase()
            .includes(words)
    );
    return (
        <div className="flex flex-col gap-3">
            <h1 className="text-2xl font-bold">Medications</h1>
            <p className="text-muted text-sm">
                Simulation reference. Viewing a medication never records a dose. Stock profile:{' '}
                {stock.label}.
            </p>
            <label className="text-sm font-semibold">
                Search by name or indication
                <input
                    type="search"
                    className="border-line mt-1 min-h-12 w-full rounded-xl border bg-white px-3 text-base font-normal"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </label>
            {found.length === 0 && <p className="text-sm">No medication matches "{query}".</p>}
            {found.map((m) => (
                <details key={m.drug} className="border-line rounded-2xl border bg-white px-4">
                    <summary className="min-h-14 cursor-pointer py-3">
                        <span className="font-bold">{m.name}</span>
                        <span className="text-muted block text-sm">{m.indication}</span>
                    </summary>
                    <div className="flex flex-col gap-5 pb-4">
                        {m.orders.map((o) => (
                            <section key={o.id} aria-label={o.context}>
                                <h2 className="text-med mb-1 text-xs font-bold tracking-wide uppercase">
                                    {o.context}
                                    {o.disabled && ' (disabled)'}
                                </h2>
                                <OrderDetails order={o} showExamples={stock.showExamples} />
                            </section>
                        ))}
                    </div>
                </details>
            ))}
            <p className="text-muted text-sm">
                NSS is 0.9% sodium chloride. D5W is 5% dextrose in water.
            </p>
        </div>
    );
};
