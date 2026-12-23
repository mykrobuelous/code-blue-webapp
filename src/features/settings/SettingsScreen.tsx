import { useState, type ReactNode } from 'react';
import { useConfirm, useController, useSession } from '@/application/context';
import { playTone, wakeLockSupported } from '@/application/effects';
import type { AppSettings } from '@/data/repository';
import { DEVICE_PROFILES, PROTOCOL, STOCK_PROFILES } from '@/domain/profiles';
import { downloadSessions } from '@/shared/download';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Notice } from '@/shared/ui/Notice';
import { version } from '../../../package.json';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-4 text-sm">
        <h2 className="text-base font-bold">{title}</h2>
        {children}
    </section>
);

const Toggle = ({
    label,
    note,
    checked,
    onChange,
}: {
    label: string;
    note?: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) => (
    <label className="flex min-h-12 items-center justify-between gap-3">
        <span>
            <span className="font-semibold">{label}</span>
            {note && <span className="text-muted block">{note}</span>}
        </span>
        <input
            type="checkbox"
            role="switch"
            className="size-6 shrink-0"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
        />
    </label>
);

const ProfilePicker = ({
    legend,
    profiles,
    value,
    disabled,
    onChange,
}: {
    legend: string;
    profiles: { id: string; label: string; description: string }[];
    value: string;
    disabled: boolean;
    onChange: (id: string) => void;
}) => (
    <fieldset disabled={disabled} className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">{legend}</legend>
        {profiles.map((p) => (
            <label key={p.id} className="flex min-h-12 items-start gap-3 py-1">
                <input
                    type="radio"
                    name={legend}
                    className="mt-0.5 size-5 shrink-0"
                    checked={value === p.id}
                    onChange={() => onChange(p.id)}
                />
                <span>
                    <span className="font-medium">{p.label}</span>
                    <span className="text-muted block">{p.description}</span>
                </span>
            </label>
        ))}
    </fieldset>
);

const REFERENCES = [
    'AHA 2025 Adult Basic Life Support',
    'AHA 2025 Adult Advanced Life Support',
    'AHA 2025 Adult Cardiac Arrest Algorithm',
    'AHA 2025 Electrical Cardioversion Algorithm',
    'AHA 2025 Adult Tachyarrhythmia and Bradycardia Algorithms',
    'AHA 2025 Special Circumstances of Resuscitation',
    'Resuscitation Council UK 2025 (supplemental, needs local adoption)',
];

export const SettingsScreen = () => {
    const controller = useController();
    const { settings, state, storage } = useSession();
    const { busy, error, run } = useConfirm();
    const [resetting, setResetting] = useState(false);
    const [exportFailed, setExportFailed] = useState(false);
    const locked = state !== null && state.phase !== 'ENDED';
    const update = (change: Partial<AppSettings>) =>
        void run(() => controller.updateSettings(change));
    const save = async (format: 'json' | 'csv') => {
        try {
            downloadSessions(await controller.exportData(), format);
            setExportFailed(false);
        } catch {
            setExportFailed(true);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <h1 className="text-2xl font-bold">Settings</h1>
            {error && !resetting && (
                <Notice tone="urgent" alert>
                    {error.message}
                </Notice>
            )}
            <Section title="Protocol and profiles">
                <p>
                    <strong>{PROTOCOL.id}</strong>, version {PROTOCOL.version.split('/')[1]}. Rhythm
                    check every 2 minutes. Epi every 3 minutes. Clinical rules cannot be edited in
                    the app.
                </p>
                {locked && (
                    <Notice tone="info">Profiles are locked until this session ends.</Notice>
                )}
                <ProfilePicker
                    legend="Device profile"
                    profiles={DEVICE_PROFILES}
                    value={locked ? state.deviceProfileId : settings.deviceProfileId}
                    disabled={locked || busy}
                    onChange={(deviceProfileId) => update({ deviceProfileId })}
                />
                <ProfilePicker
                    legend="Medication stock profile"
                    profiles={STOCK_PROFILES}
                    value={locked ? state.stockProfileId : settings.stockProfileId}
                    disabled={locked || busy}
                    onChange={(stockProfileId) => update({ stockProfileId })}
                />
            </Section>
            <Section title="Alerts and display">
                <p className="text-muted">
                    Due reminders are always shown on screen. Sound and vibration are extras and may
                    not work in the background. Do not rely on them.
                </p>
                <Toggle
                    label="Sound"
                    checked={settings.sound}
                    onChange={(sound) => {
                        if (sound) playTone();
                        update({ sound });
                    }}
                />
                <Toggle
                    label="Vibration"
                    note={'vibrate' in navigator ? undefined : 'Not supported by this browser.'}
                    checked={settings.vibration}
                    onChange={(vibration) => update({ vibration })}
                />
                <Toggle
                    label="Keep screen on during a session"
                    note={wakeLockSupported() ? undefined : 'Not supported by this browser.'}
                    checked={settings.keepAwake}
                    onChange={(keepAwake) => update({ keepAwake })}
                />
                <Toggle
                    label="Larger text"
                    checked={settings.largeText}
                    onChange={(largeText) => update({ largeText })}
                />
            </Section>
            <Section title="Simulation data">
                <p>
                    {storage === 'ENCRYPTED'
                        ? 'Sessions are encrypted and stored only in this browser.'
                        : 'Sessions are NOT being saved. They are lost when this page closes.'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                    <Button onClick={() => save('json')}>Export all JSON</Button>
                    <Button onClick={() => save('csv')}>Export all CSV</Button>
                </div>
                {exportFailed && (
                    <Notice tone="urgent" alert>
                        Export failed. Stored data could not be read.
                    </Notice>
                )}
                <Button
                    className="border-urgent text-urgent"
                    disabled={locked}
                    onClick={() => setResetting(true)}
                >
                    {locked ? 'End the session to delete data' : 'Delete all simulation data'}
                </Button>
            </Section>
            <Section title="Safety and limitations">
                <ul className="list-disc space-y-1 pl-5">
                    <li>Simulation and training only. Never use it for patient care.</li>
                    <li>It does not read ECGs, diagnose, prescribe or control devices.</li>
                    <li>Energies, doses and preparations are unapproved examples.</li>
                    <li>Keep a paper ACLS reference and record available.</li>
                    <li>Never enter patient names, numbers or other identifiers.</li>
                </ul>
            </Section>
            <Section title="Protocol references">
                <ul className="list-disc space-y-1 pl-5">
                    {REFERENCES.map((r) => (
                        <li key={r}>{r}</li>
                    ))}
                </ul>
                <p className="text-muted">
                    Listed by the project specification. This app is independent and not endorsed by
                    these organizations.
                </p>
            </Section>
            <Section title="About">
                <p>ACLS Code Leader, version {version}. Works offline after the first load.</p>
            </Section>
            {resetting && (
                <Dialog title="Delete all simulation data?" onClose={() => setResetting(false)}>
                    <p className="text-sm">
                        Every stored session is permanently deleted from this browser. Export first
                        if you need a copy. Settings are kept.
                    </p>
                    {error && (
                        <Notice tone="urgent" alert>
                            {error.message}
                        </Notice>
                    )}
                    <Button
                        tone="urgent"
                        disabled={busy}
                        onClick={() =>
                            run(
                                () => controller.resetData(),
                                () => setResetting(false)
                            )
                        }
                    >
                        Delete permanently
                    </Button>
                </Dialog>
            )}
        </div>
    );
};
