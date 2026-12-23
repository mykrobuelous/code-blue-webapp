import { Choice } from './Choice';

export type TimeChoice =
    { kind: 'NOW' } | { kind: 'EARLIER'; minutes: string; seconds: string } | { kind: 'UNKNOWN' };

interface Props {
    label: string;
    value: TimeChoice;
    onChange: (value: TimeChoice) => void;
    allowUnknown?: boolean;
}

const inputClass =
    'min-h-12 w-20 rounded-xl border border-line bg-white px-3 text-center text-lg font-semibold';

export const MinutesSeconds = ({
    minutes,
    seconds,
    onChange,
    suffix,
}: {
    minutes: string;
    seconds: string;
    onChange: (minutes: string, seconds: string) => void;
    suffix?: string;
}) => (
    <div className="flex items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
            <input
                inputMode="numeric"
                className={inputClass}
                value={minutes}
                onChange={(e) => onChange(e.target.value.replace(/\D/g, ''), seconds)}
            />
            min
        </label>
        <label className="flex items-center gap-1">
            <input
                inputMode="numeric"
                className={inputClass}
                value={seconds}
                onChange={(e) => onChange(minutes, e.target.value.replace(/\D/g, ''))}
            />
            sec
        </label>
        {suffix}
    </div>
);

/** Actual time of an event: now, some time ago, or honestly unknown. */
export const TimeField = ({ label, value, onChange, allowUnknown = true }: Props) => (
    <div className="flex flex-col gap-2">
        <Choice
            label={label}
            columns={allowUnknown ? 3 : 2}
            value={value.kind}
            options={[
                { value: 'NOW', label: 'Now' },
                { value: 'EARLIER', label: 'Earlier' },
                ...(allowUnknown ? [{ value: 'UNKNOWN' as const, label: 'Not known' }] : []),
            ]}
            onChange={(kind) =>
                onChange(kind === 'EARLIER' ? { kind, minutes: '', seconds: '' } : { kind })
            }
        />
        {value.kind === 'EARLIER' && (
            <MinutesSeconds
                minutes={value.minutes}
                seconds={value.seconds}
                suffix="ago"
                onChange={(minutes, seconds) => onChange({ kind: 'EARLIER', minutes, seconds })}
            />
        )}
        {value.kind === 'UNKNOWN' && (
            <p className="text-muted text-sm">
                The next dose time cannot be calculated from an unknown time.
            </p>
        )}
    </div>
);
