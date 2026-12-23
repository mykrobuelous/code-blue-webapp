import { useEffect, useRef } from 'react';
import type { Clocks } from '@/domain/types';
import type { AppSettings } from '@/data/repository';

let audio: AudioContext | null = null;

/** Browsers allow sound only after a tap, so the settings switch calls this directly. */
export const playTone = () => {
    try {
        audio ??= new AudioContext();
        void audio.resume();
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.2, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5);
        osc.connect(gain).connect(audio.destination);
        osc.start();
        osc.stop(audio.currentTime + 0.5);
    } catch {
        // Sound is optional. The visual prompt is always shown.
    }
};

/** Signals once when a reminder becomes due. It never records anything. */
export const useAlerts = (clocks: Clocks | undefined, settings: AppSettings) => {
    const due = `${clocks?.rhythm.state === 'DUE'}|${clocks?.epi.state === 'DUE'}`;
    const previous = useRef(due);
    useEffect(() => {
        const before = previous.current.split('|');
        const started = due.split('|').some((d, i) => d === 'true' && before[i] !== 'true');
        previous.current = due;
        if (!started) return;
        if (settings.sound) playTone();
        if (settings.vibration) navigator.vibrate?.([200, 100, 200]);
    }, [due, settings.sound, settings.vibration]);
};

export const wakeLockSupported = () => 'wakeLock' in navigator;

/** Keeps the screen on during an active session where the browser allows it. */
export const useWakeLock = (active: boolean) => {
    useEffect(() => {
        if (!active || !wakeLockSupported()) return;
        let lock: WakeLockSentinel | null = null;
        let stopped = false;
        const acquire = async () => {
            if (document.visibilityState !== 'visible') return;
            try {
                const next = await navigator.wakeLock.request('screen');
                if (stopped) void next.release();
                else lock = next;
            } catch {
                // For example low battery mode. The app works without it.
            }
        };
        void acquire();
        document.addEventListener('visibilitychange', acquire);
        return () => {
            stopped = true;
            document.removeEventListener('visibilitychange', acquire);
            void lock?.release();
        };
    }, [active]);
};
