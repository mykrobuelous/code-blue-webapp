/** Versioned configuration. Changing any value here requires a new version string. */

export type EnergyRule = 'ARREST_MONO' | 'CARD_SVT' | 'CARD_MONO_VT' | 'CARD_AF';

export interface ProtocolProfile {
    id: string;
    version: string;
    label: string;
    approval: 'UNAPPROVED';
    rhythmIntervalMs: number;
    epiIntervalMs: number;
    atropineMinIntervalMs: number;
    atropineMaxMg: number;
    adenosineMinIntervalMs: number;
    adenosineSuggestedMaxMs: number;
    amioFirstMinDefib: number;
    amioSecondMinDefib: number;
}

export const PROTOCOL: ProtocolProfile = {
    id: 'SIMULATION_UNAPPROVED',
    version: 'SIMULATION_UNAPPROVED/1.1.0',
    label: 'Simulation, not approved for clinical use',
    approval: 'UNAPPROVED',
    rhythmIntervalMs: 120_000,
    epiIntervalMs: 180_000,
    atropineMinIntervalMs: 180_000,
    atropineMaxMg: 3,
    adenosineMinIntervalMs: 60_000,
    adenosineSuggestedMaxMs: 120_000,
    amioFirstMinDefib: 3,
    /** UK-derived local convention (MA p.7 M02). Needs committee approval. */
    amioSecondMinDefib: 5,
};

export interface DeviceProfile {
    id: string;
    label: string;
    description: string;
    waveform: 'BIPHASIC' | 'UNKNOWN';
    verified: false;
    /** Null lists mean the device data is missing: no exact energy may be shown. */
    energies: Record<EnergyRule, number[]> | null;
    /** The specification supplies no maximum, so none is invented. */
    maxEnergy: number | null;
}

export const DEVICE_PROFILES: DeviceProfile[] = [
    {
        id: 'SIM_BIPHASIC_EXAMPLE',
        label: 'Simulation biphasic example',
        description:
            'Illustrative steps from the specification: DEFIB 200, 250, 300 J and CARDIOVERT 100, 150, 200 J. Not a real device.',
        waveform: 'BIPHASIC',
        verified: false,
        energies: {
            ARREST_MONO: [200, 250, 300],
            CARD_SVT: [100, 150, 200],
            CARD_MONO_VT: [100, 150, 200],
            CARD_AF: [200],
        },
        maxEnergy: null,
    },
    {
        id: 'DEVICE_NOT_IDENTIFIED',
        label: 'Device not identified',
        description:
            'No device data. The app shows "Device protocol required" instead of an energy.',
        waveform: 'UNKNOWN',
        verified: false,
        energies: null,
        maxEnergy: null,
    },
];

export interface StockProfile {
    id: string;
    label: string;
    description: string;
    verified: false;
    /** Whether the specification's example preparations may be displayed. */
    showExamples: boolean;
}

export const STOCK_PROFILES: StockProfile[] = [
    {
        id: 'SIM_STOCK_EXAMPLE',
        label: 'Simulation stock examples',
        description:
            'Shows the example preparations from the specification, always labeled as not verified.',
        verified: false,
        showExamples: true,
    },
    {
        id: 'STOCK_NOT_IDENTIFIED',
        label: 'Stock not identified',
        description: 'Hides every preparation. The app shows "Pharmacy protocol required".',
        verified: false,
        showExamples: false,
    },
];

export const DEFAULT_DEVICE_ID = 'SIM_BIPHASIC_EXAMPLE';
export const DEFAULT_STOCK_ID = 'SIM_STOCK_EXAMPLE';

/** Unknown identifiers resolve to the most restrictive profile, never to a guess. */
export const getDeviceProfile = (id: string): DeviceProfile =>
    DEVICE_PROFILES.find((p) => p.id === id) ??
    DEVICE_PROFILES.find((p) => p.id === 'DEVICE_NOT_IDENTIFIED')!;

export const getStockProfile = (id: string): StockProfile =>
    STOCK_PROFILES.find((p) => p.id === id) ??
    STOCK_PROFILES.find((p) => p.id === 'STOCK_NOT_IDENTIFIED')!;
