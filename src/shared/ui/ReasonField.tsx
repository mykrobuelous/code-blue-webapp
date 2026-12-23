import { useState } from 'react';
import { Choice } from './Choice';

interface Props {
    label: string;
    reasons: readonly string[];
    value: string;
    onChange: (reason: string) => void;
}

/** One tap reasons, with free text only when none fits. */
export const ReasonField = ({ label, reasons, value, onChange }: Props) => {
    const [other, setOther] = useState(false);
    return (
        <div className="flex flex-col gap-2">
            <Choice
                label={label}
                columns={2}
                value={other ? 'Other' : value || null}
                options={[...reasons, 'Other'].map((r) => ({ value: r, label: r }))}
                onChange={(r) => {
                    setOther(r === 'Other');
                    onChange(r === 'Other' ? '' : r);
                }}
            />
            {other && (
                <label className="text-sm">
                    Reason (no patient names or numbers)
                    <input
                        className="border-line mt-1 min-h-12 w-full rounded-xl border px-3"
                        maxLength={200}
                        value={value}
                        onChange={(e) => onChange(e.target.value)}
                    />
                </label>
            )}
        </div>
    );
};
