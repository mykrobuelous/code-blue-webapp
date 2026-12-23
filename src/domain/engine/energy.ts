import type { DeviceProfile, EnergyRule } from '../profiles';
import type { CaseState, ElectricalRecord, EnergyAdvice, Rhythm } from '../types';

export const arrestDefibs = (s: CaseState): ElectricalRecord[] =>
    s.episode
        ? s.electrical.filter((e) => e.kind === 'DEFIB' && e.episodeId === s.episode!.id)
        : [];

export const sequenceCardioversions = (s: CaseState): ElectricalRecord[] =>
    s.electrical.filter(
        (e) => e.kind === 'CARDIOVERT' && !e.duringArrest && e.tachySequence === s.tachySequence
    );

export const cardioversionRule = (rhythm: Rhythm): EnergyRule | null => {
    if (rhythm === 'SVT_REGULAR') return 'CARD_SVT';
    if (rhythm === 'MONO_VT') return 'CARD_MONO_VT';
    if (rhythm === 'AF' || rhythm === 'AFL') return 'CARD_AF';
    return null;
};

/** MA p.6. Never extrapolates past the profile and never lowers automatically. */
export const energyFor = (
    rule: EnergyRule,
    deliveredCount: number,
    lastDelivered: number | null,
    profile: DeviceProfile
): EnergyAdvice => {
    const levels = profile.energies?.[rule];
    if (!levels || levels.length === 0) return { kind: 'DEVICE_PROTOCOL_REQUIRED' };
    const planned = levels[Math.min(deliveredCount, levels.length - 1)];
    const joules =
        lastDelivered !== null && lastDelivered > planned
            ? levels.find((l) => l >= lastDelivered)
            : planned;
    if (joules === undefined)
        return { kind: 'CLINICIAN_REVIEW', lastDelivered: lastDelivered as number };
    return {
        kind: 'JOULES',
        joules,
        simulationOnly: true,
        atProfileLimit: deliveredCount > 0 && joules === levels[levels.length - 1],
    };
};

/** A04, sustained polymorphic VT: maximum manufacturer setting, no invented number. */
export const maximumEnergy = (profile: DeviceProfile): EnergyAdvice =>
    profile.maxEnergy === null
        ? { kind: 'MAXIMUM_DEVICE_SETTING' }
        : {
              kind: 'JOULES',
              joules: profile.maxEnergy,
              simulationOnly: true,
              atProfileLimit: true,
          };

export const arrestEnergy = (s: CaseState, profile: DeviceProfile): EnergyAdvice => {
    const inEpisode = arrestDefibs(s);
    const last = inEpisode.at(-1)?.joules ?? null;
    if (s.episode && s.episode.review !== 'NOT_NEEDED' && last === null) {
        const previous = s.electrical.filter((e) => e.kind === 'DEFIB').at(-1);
        if (previous) {
            // T07: device setting is reconciled by the clinician before a new exact value.
            if (s.episode.review === 'PENDING')
                return { kind: 'CLINICIAN_REVIEW', lastDelivered: previous.joules };
            if (s.episode.energyChoice === 'CONTINUE_AT_LAST')
                return energyFor('ARREST_MONO', 0, previous.joules, profile);
        }
    }
    return energyFor('ARREST_MONO', inEpisode.length, last, profile);
};
