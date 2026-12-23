import { describe, expect, it } from 'vitest';
import { sealEvents } from '@/domain/commands';
import { energyFor } from '@/domain/engine/energy';
import { blankAssessment, normalize } from '@/domain/normalize';
import { getDeviceProfile } from '@/domain/profiles';
import { effectiveEvents } from '@/domain/replay';
import type { AssessmentInput, CaseEvent, Rhythm } from '@/domain/types';
import { ASYSTOLE, PEA, PVT, Sim, VF, noFlags, pulse } from '../sim';

const RHYTHMS: Rhythm[] = [
    'VF',
    'MONO_VT',
    'POLY_VT',
    'ASYSTOLE',
    'ORGANIZED_OTHER',
    'SVT_REGULAR',
    'AF',
    'AFL',
    'SINUS_TACH',
    'BRADY',
    'AV_BLOCK',
    'WIDE_UNKNOWN',
    'UNKNOWN',
];

describe('normalization', () => {
    it.each(RHYTHMS)('%s without circulation is an arrest', (rhythm) => {
        const n = normalize(blankAssessment({ circulation: 'ABSENT', rhythm }), false);
        expect(n.kind).toBe('ARREST');
        const shock = ['VF', 'MONO_VT', 'POLY_VT'].includes(rhythm);
        expect(n).toMatchObject({ defibEligible: shock });
        const s = new Sim().assess({ circulation: 'ABSENT', rhythm });
        expect(s.rec.interventionType).toBe(
            shock ? 'DEFIB' : ['WIDE_UNKNOWN', 'UNKNOWN'].includes(rhythm) ? 'CPR_IDENTIFY' : 'CPR'
        );
    });

    it.each(RHYTHMS)('%s with pulse and nothing else known never yields a due drug', (rhythm) => {
        const s = new Sim().assess({ circulation: 'PRESENT', rhythm });
        expect(s.rec.medications.filter((m) => m.status === 'DUE')).toEqual([]);
        expect(['DEFIB', 'CARDIOVERT']).not.toContain(s.rec.interventionType);
    });

    it.each(['VF', 'ASYSTOLE'] as const)('%s with a pulse is inconsistent', (rhythm) => {
        const s = new Sim().assess({ circulation: 'PRESENT', rhythm });
        expect(s.rec).toMatchObject({ interventionType: 'REASSESS', priority: 'P0' });
        expect(s.state.phase).toBe('ASSESS');
    });

    it('uncertain pulse without arrest criteria asks for reassessment', () => {
        const s = new Sim().assess({ circulation: 'UNCERTAIN', rhythm: 'MONO_VT' });
        expect(s.rec.sourceRuleId).toBe('N03');
        expect(s.rec.warnings[0]).toContain('Heart sounds alone');
    });

    it('uncertain pulse during an arrest stays in the arrest branch', () => {
        const s = new Sim()
            .assess(VF)
            .shock(200)
            .at(120)
            .assess({ circulation: 'UNCERTAIN', rhythm: 'VF' });
        expect(s.rec.interventionType).toBe('DEFIB');
    });

    it('uncertain pulse with sustained polymorphic VT still gets DEFIB', () => {
        const s = new Sim().assess({
            circulation: 'UNCERTAIN',
            rhythm: 'POLY_VT',
            sustained: 'YES',
        });
        expect(s.rec).toMatchObject({ interventionType: 'DEFIB', sync: 'SYNC_OFF' });
        expect(s.shock(200).state.phase).toBe('PULSE_REASSESS');
    });

    it('out of adult scope hands off', () => {
        const s = new Sim().assess({ ...VF, scope: 'OUT_OF_SCOPE' });
        expect(s.rec.interventionType).toBe('SPECIALIST_HANDOFF');
        expect(s.rec.medications).toEqual([]);
    });
});

describe('state transitions (MA p.18)', () => {
    it('starts in ASSESS and never assumes treatment', () => {
        const s = new Sim();
        expect(s.state.phase).toBe('ASSESS');
        expect(s.at(9999).view.counts.epiArrestDosesCase).toBe(0);
    });
    it('PEA and asystole enter ARREST_CPR with Epi due', () => {
        for (const r of [PEA, ASYSTOLE]) {
            const s = new Sim().assess(r);
            expect(s.state.phase).toBe('ARREST_CPR');
            expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'DUE', ruleId: 'E01' });
        }
    });
    it('the CPR cycle only starts when CPR is recorded', () => {
        const s = new Sim().assess(PEA, false);
        expect(s.view.clocks.rhythm.state).toBe('NOT_STARTED');
        s.at(10).do({ kind: 'CPR', actualAt: 10_000 });
        expect(s.at(30).view.clocks.rhythm).toEqual({ state: 'RUNNING', remainingMs: 100_000 });
    });
    it('early reassessment is accepted and flagged', () => {
        const s = new Sim().assess(VF).shock(200).at(45).assess(PEA);
        expect(s.ledger.findLast((e) => e.type === 'ASSESS_CONFIRMED')!.payload).toMatchObject({
            early: true,
        });
        expect(s.state.phase).toBe('ARREST_CPR');
    });
    it('pulse during arrest asks for ROSC and never infers it', () => {
        const s = new Sim().assess(PEA).give('EPINEPHRINE', 1).at(60).assess(pulse('SINUS_TACH'));
        expect(s.rec.interventionType).toBe('CONFIRM_ROSC');
        expect(s.state.phase).toBe('ARREST_CPR');
        expect(s.view.clocks.epi.state).toBe('RUNNING');
    });
    it('loss of pulse goes straight to arrest and pulse energy is not reused', () => {
        const s = new Sim()
            .assess(pulse('MONO_VT', { stability: 'UNSTABLE' }))
            .cardiovert(100)
            .at(10)
            .assess(PVT);
        expect(s.rec).toMatchObject({
            interventionType: 'DEFIB',
            energy: { joules: 200 },
            attemptNumber: 1,
        });
        expect(s.view.counts).toMatchObject({ cardiovertCase: 1, arrestDefibCase: 0 });
    });
    it('pulse DEFIB is not counted as an arrest DEFIB', () => {
        const s = new Sim().assess(pulse('POLY_VT', { sustained: 'YES' })).shock(300);
        expect(s.view.counts).toMatchObject({ pulseDefibCase: 1, arrestDefibCase: 0 });
    });
    it('END_CASE makes the case read only', () => {
        const s = new Sim().assess(PEA).at(60).do({ kind: 'END', reason: 'Scenario complete' });
        expect(s.rec.interventionType).toBe('HISTORY_ONLY');
        expect(s.at(600).view.clocks.codeElapsedMs).toBe(60_000);
        expect(s.try({ kind: 'CPR', actualAt: 0 })).toMatchObject({ error: 'CASE_ENDED' });
    });
    it('ending needs a reason; ROSC and re-arrest need the right phase', () => {
        const s = new Sim();
        expect(s.try({ kind: 'END', reason: ' ' })).toMatchObject({ error: 'REASON_REQUIRED' });
        expect(s.try({ kind: 'ROSC', actualAt: 0 })).toMatchObject({ error: 'NOT_ALLOWED_NOW' });
        expect(s.try({ kind: 'REARREST', actualAt: 0 })).toMatchObject({
            error: 'NOT_ALLOWED_NOW',
        });
        expect(s.try({ kind: 'CPR', actualAt: 0 })).toMatchObject({ error: 'NOT_ALLOWED_NOW' });
    });
});

describe('energy', () => {
    const device = getDeviceProfile('SIM_BIPHASIC_EXAMPLE');
    it('never extrapolates past the profile', () => {
        expect(energyFor('ARREST_MONO', 9, 300, device)).toMatchObject({
            joules: 300,
            atProfileLimit: true,
        });
    });
    it('never drops below the last delivered energy', () => {
        expect(energyFor('ARREST_MONO', 1, 300, device)).toMatchObject({ joules: 300 });
        expect(energyFor('ARREST_MONO', 1, 360, device)).toEqual({
            kind: 'CLINICIAN_REVIEW',
            lastDelivered: 360,
        });
    });
    it('keeps the actual energy when it differs from the suggestion', () => {
        const s = new Sim().assess(VF).shock(300);
        expect(s.ledger.at(-2)!.payload).toMatchObject({
            joules: 300,
            plan: { offPlan: false, detail: 'Suggested 200 J, delivered 300 J.' },
        });
        expect(s.at(120).assess(VF).rec.energy).toMatchObject({ joules: 300 });
    });
    it('keeps the sequence for the same tachycardia and restarts for a new one', () => {
        const u = (r: Rhythm, more: Partial<AssessmentInput> = {}) =>
            pulse(r, { stability: 'UNSTABLE', ...more });
        const s = new Sim().assess(u('MONO_VT')).cardiovert(100).assess(u('MONO_VT'));
        expect(s.rec.energy).toMatchObject({ joules: 150 });
        s.assess(u('UNKNOWN')).assess(u('MONO_VT'));
        expect(s.rec.energy).toMatchObject({ joules: 150 });
        s.assess(u('SVT_REGULAR'));
        expect(s.rec.energy).toMatchObject({ joules: 100 });
        s.cardiovert(100).assess(u('SVT_REGULAR', { newTachySequence: true }));
        expect(s.rec.energy).toMatchObject({ joules: 100 });
    });
    it('rejects a delivery for an outdated assessment or a bad value', () => {
        const s = new Sim().assess(VF);
        const base = {
            kind: 'ELECTRICAL',
            device: 'DEFIB',
            actualAt: 0,
            cprResumed: true,
        } as const;
        expect(s.try({ ...base, joules: 200, assessmentId: 'old' })).toMatchObject({
            error: 'STALE_ASSESSMENT',
        });
        for (const joules of [0, -5, NaN, 12.5, 5000])
            expect(s.try({ ...base, joules, assessmentId: null, reason: 'x' })).toMatchObject({
                error: 'INVALID_VALUE',
            });
    });
    it('records the critical unsynchronized exception with a reason', () => {
        const s = new Sim().assess(pulse('MONO_VT', { stability: 'UNSTABLE' }));
        const cmd = {
            kind: 'ELECTRICAL',
            device: 'DEFIB',
            joules: 200,
            assessmentId: s.state.assessment!.id,
            actualAt: 0,
            cprResumed: false,
            syncException: true,
        } as const;
        expect(s.try(cmd)).toMatchObject({ error: 'REASON_REQUIRED' });
        s.do({ ...cmd, reason: 'Sync not achieved' });
        expect(s.ledger.at(-1)!.payload).toMatchObject({
            syncException: true,
            plan: { offPlan: true },
        });
        expect(s.state.phase).toBe('PULSE_REASSESS');
    });
    it('a late DEFIB record counts but does not use up the current authorization', () => {
        const s = new Sim().assess(VF).at(60).do({
            kind: 'ELECTRICAL',
            device: 'DEFIB',
            joules: 200,
            assessmentId: null,
            actualAt: 0,
            cprResumed: false,
            reason: 'Recorded late',
        });
        expect(s.rec).toMatchObject({ interventionType: 'DEFIB', attemptNumber: 2 });
    });
});

describe('Epi and Amio guards', () => {
    const afterDefibs = (n: number, start = VF) => {
        const s = new Sim();
        for (let i = 0; i < n; i++)
            s.at(i * 120)
                .assess(start)
                .shock(300);
        return s;
    };
    it('due Epi waits behind an immediate DEFIB', () => {
        const s = new Sim().assess(PEA).at(120).assess(VF);
        expect(s.med('EPINEPHRINE').status).toBe('AFTER_DEFIB');
    });
    it('unknown dose time blocks the repeat until corrected', () => {
        const s = new Sim().assess(PEA).at(60).give('EPINEPHRINE', 1, undefined, null).at(600);
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'T05' });
        const id = s.state.doses[0].eventId;
        s.do({
            kind: 'CORRECT',
            eventId: id,
            reason: 'Time found',
            change: { action: 'AMEND', actualAt: 500_000 },
        });
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'WAIT', waitMs: 80_000 });
    });
    it('a different dose needs review before the next prompt', () => {
        const s = new Sim().assess(PEA).give('EPINEPHRINE', 0.5, 'Partial dose').at(400);
        expect(s.med('EPINEPHRINE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            needsDoseReview: true,
        });
        s.do({ kind: 'DOSE_REVIEW', drug: 'EPINEPHRINE' });
        expect(s.med('EPINEPHRINE').status).toBe('DUE');
        expect(s.try({ kind: 'DOSE_REVIEW', drug: 'EPINEPHRINE' })).toMatchObject({
            error: 'NOT_ALLOWED_NOW',
        });
    });
    it('a late first Amio offers 300 mg only, then needs another DEFIB', () => {
        const s = afterDefibs(5);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'DUE', dose: { amount: 300 } });
        s.give('AMIODARONE', 300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'U04' });
        s.at(700).assess(VF).shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'DUE', dose: { amount: 150 } });
    });
    it('an unexpected Amio total stays in clinician review', () => {
        const s = afterDefibs(3)
            .give('AMIODARONE', 150, 'Short supply')
            .do({ kind: 'DOSE_REVIEW', drug: 'AMIODARONE' });
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'M03' });
    });
    it('polymorphic VT or long QT earlier in the arrest blocks routine Amio', () => {
        const s = afterDefibs(2)
            .at(300)
            .assess({ circulation: 'ABSENT', rhythm: 'POLY_VT', qt: 'NORMAL' })
            .shock(300)
            .at(420)
            .assess(VF)
            .shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'M04' });
    });
    it.each([
        ['LONG', 'REVIEW_REQUIRED', 'INELIGIBLE'],
        ['NORMAL', 'INELIGIBLE', 'REVIEW_REQUIRED'],
        ['UNKNOWN', 'INELIGIBLE', 'REVIEW_REQUIRED'],
    ] as const)('pulseless polymorphic VT, QT %s', (qt, mag, amio) => {
        const s = new Sim().assess({ circulation: 'ABSENT', rhythm: 'POLY_VT', qt });
        expect(s.rec).toMatchObject({
            interventionType: 'DEFIB',
            energy: { kind: 'MAXIMUM_DEVICE_SETTING' },
        });
        expect(s.med('MAGNESIUM_SULFATE').status).toBe(mag);
        expect(s.med('AMIODARONE').status).toBe(amio);
    });
    it('a pulse infusion is never an arrest dose', () => {
        const s = new Sim().assess(pulse('MONO_VT', { stability: 'STABLE' }));
        expect(s.med('AMIODARONE')).toMatchObject({
            status: 'DUE',
            dose: { kind: 'INFUSION', amount: 150, durationMin: 10 },
        });
        s.do({
            kind: 'INFUSION_START',
            drug: 'AMIODARONE',
            dose: 150,
            unit: 'mg',
            rate: null,
            rateUnit: null,
            route: 'IV',
            indication: 'Stable monomorphic VT',
            actualAt: 0,
        });
        expect(s.med('AMIODARONE').status).toBe('GIVEN');
        for (let i = 1; i <= 3; i++)
            s.at(i * 120)
                .assess(VF)
                .shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'DUE', dose: { amount: 300 } });
        expect(s.view.counts).toMatchObject({ amioArrestMgEpisode: 0, amioInfusionMgCase: 150 });
    });
    it('an Epi infusion never moves the arrest Epi count', () => {
        const s = new Sim().assess(
            pulse('AV_BLOCK', { stability: 'UNSTABLE', bradySubtype: 'MOBITZ_II' })
        );
        s.do({
            kind: 'INFUSION_START',
            drug: 'EPINEPHRINE',
            dose: null,
            unit: null,
            rate: 4,
            rateUnit: 'mcg/min',
            route: 'IV',
            indication: 'Unstable bradycardia',
            actualAt: 0,
            reason: 'Team leader decision',
        });
        expect(s.med('EPINEPHRINE').status).toBe('GIVEN');
        const id = s.state.infusions[0].eventId;
        s.at(60).do({ kind: 'INFUSION_STOP', infusionId: id, completed: false, actualAt: 60_000 });
        expect(
            s.try({ kind: 'INFUSION_STOP', infusionId: id, completed: false, actualAt: 60_000 })
        ).toMatchObject({ ok: false });
        expect(s.assess(PEA).med('EPINEPHRINE').status).toBe('DUE');
        expect(s.view.counts.epiArrestDosesCase).toBe(0);
    });
});

describe('pulse medication guards', () => {
    const svt = (flags = {}, more: Partial<AssessmentInput> = {}) =>
        new Sim().assess(
            pulse('SVT_REGULAR', {
                stability: 'STABLE',
                vagal: 'UNSUCCESSFUL',
                flags: { ...noFlags, ...flags },
                ...more,
            })
        );
    it.each(['asthma', 'avBlock', 'preexcitation'])(
        '%s blocks Adenosine, unknown needs review',
        (f) => {
            const blocked = svt({ [f]: 'YES' }).med('ADENOSINE');
            expect(blocked.status).toBe('INELIGIBLE');
            expect(blocked.contraindications).toHaveLength(1);
            expect(svt({ [f]: 'UNKNOWN' }).med('ADENOSINE').status).toBe('REVIEW_REQUIRED');
        }
    );
    it.each(['centralIv', 'transplant'])('%s needs an Adenosine dose review', (f) => {
        expect(svt({ [f]: 'YES' }).med('ADENOSINE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            dose: null,
        });
        expect(svt({ [f]: 'UNKNOWN' }).med('ADENOSINE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            dose: null,
        });
    });
    it('needs a vagal outcome before Adenosine', () => {
        expect(svt({}, { vagal: 'UNKNOWN' }).rec).toMatchObject({
            interventionType: 'VAGAL',
            title: 'VAGAL MANEUVER',
        });
        expect(svt({}, { vagal: 'NOT_DONE' }).med('ADENOSINE').status).toBe('INELIGIBLE');
        expect(svt({}, { vagal: 'INAPPROPRIATE' }).med('ADENOSINE').status).toBe('DUE');
    });
    it('Amio with pulse: QT risk blocks, unknown needs review', () => {
        const vt = (qtRisk: 'YES' | 'UNKNOWN') =>
            new Sim().assess(
                pulse('MONO_VT', { stability: 'STABLE', flags: { ...noFlags, qtRisk } })
            );
        expect(vt('YES').med('AMIODARONE').status).toBe('INELIGIBLE');
        expect(vt('UNKNOWN').med('AMIODARONE').status).toBe('REVIEW_REQUIRED');
    });
    const brady = (more: Partial<AssessmentInput>) =>
        pulse('BRADY', { stability: 'UNSTABLE', bradySubtype: 'SINUS', ...more });
    it.each(['SINUS', 'JUNCTIONAL', 'AF_SLOW', 'MOBITZ_I'] as const)(
        'Atro is due for unstable %s',
        (bradySubtype) => {
            expect(new Sim().assess(brady({ bradySubtype })).med('ATROPINE')).toMatchObject({
                status: 'DUE',
                dose: { amount: 1 },
            });
        }
    );
    it.each(['MOBITZ_II', 'COMPLETE_BLOCK', 'VENT_ESCAPE', 'OTHER', 'UNKNOWN'] as const)(
        'Atro needs review for %s',
        (bradySubtype) => {
            expect(new Sim().assess(brady({ bradySubtype })).med('ATROPINE').status).toBe(
                'REVIEW_REQUIRED'
            );
        }
    );
    it('transplant or toxicity blocks Atro; unknown needs review', () => {
        for (const f of ['transplant', 'drugToxicity']) {
            expect(
                new Sim().assess(brady({ flags: { ...noFlags, [f]: 'YES' } })).med('ATROPINE')
                    .status
            ).toBe('INELIGIBLE');
            expect(
                new Sim().assess(brady({ flags: { ...noFlags, [f]: 'UNKNOWN' } })).med('ATROPINE')
                    .status
            ).toBe('REVIEW_REQUIRED');
        }
    });
    it('Atro repeats after 3 min and a new assessment', () => {
        const s = new Sim().assess(brady({})).give('ATROPINE', 1);
        expect(s.at(179).med('ATROPINE')).toMatchObject({ status: 'WAIT', waitMs: 1000 });
        expect(s.at(180).med('ATROPINE').timing).toBe('Reassess first');
        expect(s.assess(brady({})).med('ATROPINE').status).toBe('DUE');
        expect(s.assess(brady({ atropineIneffective: 'YES' })).med('ATROPINE').status).toBe(
            'INELIGIBLE'
        );
    });
    it('PEA never shows Atro', () => {
        expect(new Sim().assess({ circulation: 'ABSENT', rhythm: 'BRADY' }).has('ATROPINE')).toBe(
            false
        );
    });
    it('stable AF, AFL, sinus tachycardia and wide rhythms have no due drug', () => {
        for (const r of ['AF', 'AFL', 'SINUS_TACH', 'WIDE_UNKNOWN', 'UNKNOWN'] as const) {
            const s = new Sim().assess(pulse(r, { stability: 'STABLE', regular: 'YES' }));
            expect(s.rec.medications.some((m) => m.status === 'DUE')).toBe(false);
        }
    });
    it('polymorphic VT: unknown or ended episodes do not trigger DEFIB', () => {
        expect(new Sim().assess(pulse('POLY_VT')).rec.interventionType).toBe('REASSESS');
        const s = new Sim().assess(pulse('POLY_VT', { sustained: 'NO', qt: 'LONG' }));
        expect(s.rec.interventionType).toBe('EXPERT_REVIEW');
        expect(s.med('MAGNESIUM_SULFATE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            dose: { amount: 1, amountMax: 2, unit: 'g' },
        });
    });
});

describe('re-arrest', () => {
    const again = (
        resumeRoutineDrugs: boolean,
        energy: 'CONTINUE_AT_LAST' | 'RESTART_SEQUENCE' = 'RESTART_SEQUENCE'
    ) =>
        new Sim()
            .assess(VF)
            .shock(200)
            .at(120)
            .assess(VF)
            .shock(250)
            .give('EPINEPHRINE', 1)
            .at(180)
            .do({ kind: 'ROSC', actualAt: 180_000 })
            .at(200)
            .do({ kind: 'REARREST', actualAt: 200_000 })
            .do({ kind: 'REARREST_REVIEW', resumeRoutineDrugs, energy })
            .assess(PEA);
    it('shows CPR first, then keeps the earlier Epi time after review', () => {
        const s = new Sim()
            .assess(PEA)
            .at(60)
            .do({ kind: 'ROSC', actualAt: 60_000 })
            .do({ kind: 'REARREST', actualAt: 60_000 });
        expect(s.rec.title).toBe('CPR AND ASSESS');
        expect(again(true).med('EPINEPHRINE')).toMatchObject({ status: 'WAIT', waitMs: 100_000 });
    });
    it('respects the choice to keep routine prompts off', () => {
        expect(again(false).at(900).med('EPINEPHRINE').status).toBe('REVIEW_REQUIRED');
    });
    it('uses the reviewed energy choice', () => {
        expect(again(true).assess(VF).rec.energy).toMatchObject({ joules: 200 });
        expect(again(true, 'CONTINUE_AT_LAST').assess(VF).rec.energy).toMatchObject({
            joules: 250,
        });
    });
    it('does not repeat Amio across arrests', () => {
        const s = new Sim();
        for (let i = 0; i < 3; i++)
            s.at(i * 120)
                .assess(VF)
                .shock(300);
        s.give('AMIODARONE', 300)
            .at(300)
            .do({ kind: 'ROSC', actualAt: 300_000 })
            .at(400)
            .assess(VF)
            .do({ kind: 'REARREST_REVIEW', resumeRoutineDrugs: true, energy: 'CONTINUE_AT_LAST' })
            .shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'U05' });
    });
});

describe('corrections and clock', () => {
    it('voiding keeps the original and recomputes counts', () => {
        const s = new Sim().assess(VF).shock(200).at(120).assess(VF).shock(250);
        const second = s.state.electrical[1].eventId;
        const size = s.ledger.length;
        s.do({
            kind: 'CORRECT',
            eventId: second,
            reason: 'Entered by mistake',
            change: { action: 'VOID' },
        });
        expect(s.ledger).toHaveLength(size + 1);
        expect(s.view.counts.arrestDefibEpisode).toBe(1);
        expect(s.med('EPINEPHRINE').status).toBe('INELIGIBLE');
        expect(s.rec.interventionType).toBe('DEFIB');
        expect(
            s.try({ kind: 'CORRECT', eventId: second, reason: 'x', change: { action: 'VOID' } })
        ).toMatchObject({ error: 'NOT_CORRECTABLE' });
    });
    it('amends dose and energy, needs a reason and valid fields', () => {
        const s = new Sim().assess(VF).shock(200);
        const id = s.state.electrical[0].eventId;
        expect(
            s.try({ kind: 'CORRECT', eventId: id, reason: '', change: { action: 'VOID' } })
        ).toMatchObject({ error: 'REASON_REQUIRED' });
        expect(
            s.try({ kind: 'CORRECT', eventId: id, reason: 'x', change: { action: 'AMEND' } })
        ).toMatchObject({ error: 'INVALID_VALUE' });
        expect(
            s.try({
                kind: 'CORRECT',
                eventId: id,
                reason: 'x',
                change: { action: 'AMEND', dose: 3 },
            })
        ).toMatchObject({ error: 'INVALID_VALUE' });
        expect(
            s.try({
                kind: 'CORRECT',
                eventId: s.ledger[0].id,
                reason: 'x',
                change: { action: 'VOID' },
            })
        ).toMatchObject({ error: 'NOT_CORRECTABLE' });
        s.do({
            kind: 'CORRECT',
            eventId: id,
            reason: 'x',
            change: { action: 'AMEND', joules: 250 },
        });
        expect(s.state.electrical[0].joules).toBe(250);
        expect(s.ledger.find((e) => e.id === id)!.payload).toMatchObject({ joules: 200 });
    });
    it('treatment stays arrest treatment when the opening assessment is voided', () => {
        const s = new Sim()
            .assess(VF)
            .shock(200)
            .at(120)
            .assess(VF)
            .shock(250)
            .give('EPINEPHRINE', 1);
        const first = s.ledger.find((e) => e.type === 'ASSESS_CONFIRMED')!.id;
        s.do({
            kind: 'CORRECT',
            eventId: first,
            reason: 'Wrong entry',
            change: { action: 'VOID' },
        });
        expect(s.view.counts).toMatchObject({ arrestDefibEpisode: 2, epiArrestDosesEpisode: 1 });
        expect(s.state.episode?.epiEligible).toBe(true);
    });
    it('rejects future and pre-session times', () => {
        const s = new Sim().assess(PEA);
        const d = {
            kind: 'DRUG',
            drug: 'EPINEPHRINE',
            dose: 1,
            unit: 'mg',
            route: 'IO',
            indication: 'x',
        } as const;
        expect(s.try({ ...d, actualAt: 90_000 })).toMatchObject({ error: 'INVALID_TIME' });
        expect(s.try({ ...d, actualAt: -5 })).toMatchObject({ error: 'INVALID_TIME' });
    });
    it('reconciliation shifts uncertain times, or marks them unknown after a reload', () => {
        const make = (runtime: string) => {
            const s = new Sim().assess(PEA).at(60);
            s.quality = 'RECONCILE';
            s.runtimeId = runtime;
            s.give('EPINEPHRINE', 1);
            s.runtimeId = 'run-2';
            const [ev] = sealEvents(
                [
                    {
                        type: 'CLOCK_RECONCILED',
                        payload: { offsetMs: 30_000, shiftMs: 30_000 },
                        actualAt: 90_000,
                    },
                ],
                {
                    caseId: 'case-1',
                    version: s.ledger.length,
                    episodeId: null,
                    assessmentId: null,
                    profileVersion: 'x',
                    now: 90_000,
                    wall: 60_000,
                    monotonicMs: 0,
                    runtimeId: 'run-2',
                    quality: 'MONOTONIC_OK',
                    requestId: 'rec',
                    newId: s.nextId,
                }
            );
            s.ledger = [...s.ledger, ev as CaseEvent];
            s.quality = 'MONOTONIC_OK';
            return s.at(100);
        };
        expect(make('run-2').med('EPINEPHRINE')).toMatchObject({ status: 'WAIT', waitMs: 170_000 });
        const lost = make('run-1b');
        expect(lost.med('EPINEPHRINE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'T05' });
        expect(effectiveEvents(lost.ledger).uncertainIds).toHaveLength(1);
        expect(lost.state.clockOffsetMs).toBe(30_000);
    });
});

it('causes never change the main action and can be cleared', () => {
    const s = new Sim().assess(VF);
    const rec = { ...s.rec, id: '' };
    for (const cause of ['POTASSIUM', 'TOXINS', 'HYPOXIA'] as const)
        s.do({ kind: 'CAUSE', cause, evidence: 'SUSPECTED' });
    expect({ ...s.rec, id: '' }).toEqual(rec);
    expect(s.view.causeCards).toHaveLength(5);
    s.do({ kind: 'CAUSE', cause: 'TOXINS', evidence: 'CLEARED' });
    expect(s.view.causeCards).toHaveLength(3);
});
