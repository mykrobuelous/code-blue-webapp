import { describe, expect, it } from 'vitest';
import { blankAssessment } from '@/domain/normalize';
import { effectiveEvents } from '@/domain/replay';
import { ASYSTOLE, PEA, PVT, Sim, VF, pulse } from '../sim';

/** One test per row of the v1.1 test matrices (MA p.16 and p.17). */
describe('acceptance matrix A: arrest', () => {
    it('AT01 unresponsive, abnormal breathing, no definite pulse, mono VT', () => {
        const s = new Sim().assess(
            {
                circulation: 'UNCERTAIN',
                responsiveness: 'UNRESPONSIVE',
                breathing: 'ABNORMAL',
                rhythm: 'MONO_VT',
            },
            false
        );
        expect(s.state.phase).toBe('ARREST_READY');
        expect(s.rec.interventionType).toBe('DEFIB');
        expect(s.rec.sync).toBe('SYNC_OFF');
        expect(s.rec.warnings.join()).toContain('CPR');
    });

    it('AT02 VF, DEFIB 1, then 120 sec', () => {
        const s = new Sim().assess(VF).shock(200).at(120);
        expect(s.rec.interventionType).toBe('REASSESS');
        expect(s.state.phase).toBe('ARREST_CPR');
        expect(s.view.clocks.rhythm).toEqual({ state: 'DUE', overdueMs: 0 });
        expect(s.view.counts.arrestDefibEpisode).toBe(1);
        expect(s.med('EPINEPHRINE').status).toBe('INELIGIBLE');
    });

    it('AT03 DEFIB 2 at 120 makes Epi due; 1 mg at 130 is next due at 310', () => {
        const s = new Sim().assess(VF).shock(200).at(120).assess(VF);
        expect(s.rec.energy).toMatchObject({ joules: 250 });
        s.shock(250);
        expect(s.med('EPINEPHRINE').status).toBe('DUE');
        s.at(130).give('EPINEPHRINE', 1);
        expect(s.at(309).med('EPINEPHRINE')).toMatchObject({ status: 'WAIT', waitMs: 1000 });
        expect(s.at(310).med('EPINEPHRINE').status).toBe('DUE');
    });

    const third = () =>
        new Sim()
            .assess(VF)
            .shock(200)
            .at(120)
            .assess(VF)
            .shock(250)
            .give('EPINEPHRINE', 1)
            .at(240)
            .assess(VF);

    it('AT04 Amio previews before DEFIB 3 and is due only after delivery', () => {
        const s = third();
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'AFTER_DEFIB', dose: { amount: 300 } });
        const early = s.try({
            kind: 'DRUG',
            drug: 'AMIODARONE',
            dose: 300,
            unit: 'mg',
            route: 'IV',
            indication: 'x',
            actualAt: 240_000,
        });
        expect(early).toMatchObject({ ok: false, error: 'REASON_REQUIRED' });
        s.shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'DUE', dose: { amount: 300 } });
    });

    it('AT05 PEA after 300 mg: no DEFIB, no Amio, Epi due, total kept', () => {
        const s = third().shock(300).give('AMIODARONE', 300).at(360).assess(PEA);
        expect(s.rec.interventionType).toBe('CPR');
        expect(s.med('AMIODARONE').status).toBe('INELIGIBLE');
        expect(s.med('EPINEPHRINE').status).toBe('DUE');
        expect(s.view.counts.amioArrestMgEpisode).toBe(300);
    });

    it('AT06 second Amio only after the fifth DEFIB; total 450', () => {
        const s = third()
            .shock(300)
            .give('AMIODARONE', 300)
            .at(360)
            .assess(PEA)
            .at(480)
            .assess(VF)
            .shock(300);
        expect(s.med('AMIODARONE').status).toBe('INELIGIBLE');
        s.at(600).assess(VF);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'AFTER_DEFIB', dose: { amount: 150 } });
        s.shock(300);
        expect(s.med('AMIODARONE')).toMatchObject({ status: 'DUE', dose: { amount: 150 } });
        s.give('AMIODARONE', 150);
        expect(s.view.counts.amioArrestMgEpisode).toBe(450);
        expect(s.at(720).assess(VF).shock(300).med('AMIODARONE').status).toBe('INELIGIBLE');
    });

    it('AT07 PEA with Epi at 0, VF at 120: DEFIB now, Epi waits 60 sec', () => {
        const s = new Sim().assess(PEA).give('EPINEPHRINE', 1).at(120).assess(VF);
        expect(s.rec.interventionType).toBe('DEFIB');
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'WAIT', waitMs: 60_000 });
    });

    it('AT08 PEA after one DEFIB: Epi eligible at once', () => {
        const s = new Sim().assess(VF).shock(200).at(120).assess(PEA);
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'DUE', ruleId: 'E01' });
    });

    it('AT09 asystole at 20 minutes without a cause: no routine special drugs', () => {
        const s = new Sim().assess(ASYSTOLE).at(1200).assess(ASYSTOLE);
        for (const d of [
            'CALCIUM_GLUCONATE',
            'SODIUM_BICARBONATE',
            'MAGNESIUM_SULFATE',
            'ATROPINE',
        ] as const)
            expect(s.has(d)).toBe(false);
        expect(s.view.causeCards).toEqual([]);
    });

    it('AT10 late Epi at 330: exactly one prompt at 510', () => {
        const s = new Sim().assess(PEA).at(330).give('EPINEPHRINE', 1).at(510);
        const epi = s.rec.medications.filter((m) => m.drug === 'EPINEPHRINE');
        expect(epi).toHaveLength(1);
        expect(epi[0]).toMatchObject({ status: 'DUE', overdueMs: 0, dose: { amount: 1 } });
    });

    it('AT11 a delivered DEFIB uses up the authorization', () => {
        const s = new Sim().assess(VF).shock(200).at(5);
        expect(s.rec.interventionType).toBe('CPR');
        const again = s.try({
            kind: 'ELECTRICAL',
            device: 'DEFIB',
            joules: 200,
            actualAt: 5000,
            cprResumed: true,
            assessmentId: s.state.assessment!.id,
        });
        expect(again).toMatchObject({ ok: false, error: 'REASON_REQUIRED' });
        expect(s.view.counts.arrestDefibEpisode).toBe(1);
        expect(s.assess(VF).rec.interventionType).toBe('DEFIB');
    });

    it('AT12 ROSC then recurrent pulseless VT', () => {
        const s = third()
            .shock(300)
            .give('AMIODARONE', 300)
            .at(300)
            .do({ kind: 'ROSC', actualAt: 300_000 });
        expect(s.state.phase).toBe('ROSC');
        expect(s.rec.medications).toEqual([]);
        expect(s.view.clocks.rhythm.state).toBe('IDLE');
        expect(s.at(900).view.clocks.episodeElapsedMs).toBe(300_000);
        s.assess(PVT);
        expect(s.state.episodes).toHaveLength(2);
        expect(s.rec.interventionType).toBe('DEFIB');
        expect(s.rec.energy).toEqual({ kind: 'CLINICIAN_REVIEW', lastDelivered: 300 });
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'T07' });
        expect(s.med('AMIODARONE').status).toBe('REVIEW_REQUIRED');
        expect(s.view.counts).toMatchObject({ amioArrestMgCase: 300, arrestDefibCase: 3 });
    });
});

describe('acceptance matrix B: pulse and faults', () => {
    const svt = () =>
        new Sim().assess(pulse('SVT_REGULAR', { stability: 'STABLE', vagal: 'UNSUCCESSFUL' }));

    it('AT13 Adenosine 6, then 12 after 60 sec and reassessment, no third', () => {
        const s = svt();
        expect(s.med('ADENOSINE')).toMatchObject({ status: 'DUE', dose: { amount: 6 } });
        s.give('ADENOSINE', 6);
        expect(s.at(59).med('ADENOSINE').status).toBe('WAIT');
        expect(s.at(70).med('ADENOSINE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            timing: 'Reassess first',
        });
        s.assess(pulse('SVT_REGULAR', { stability: 'STABLE', vagal: 'UNSUCCESSFUL' }));
        expect(s.med('ADENOSINE')).toMatchObject({ status: 'DUE', dose: { amount: 12 } });
        s.give('ADENOSINE', 12)
            .at(200)
            .assess(pulse('SVT_REGULAR', { stability: 'STABLE', vagal: 'UNSUCCESSFUL' }));
        expect(s.med('ADENOSINE').status).toBe('INELIGIBLE');
    });

    it('AT14 SVT becomes unstable: CARDIOVERT 100 J, no second Adenosine', () => {
        const s = svt()
            .give('ADENOSINE', 6)
            .at(65)
            .assess(pulse('SVT_REGULAR', { stability: 'UNSTABLE' }));
        expect(s.rec).toMatchObject({
            interventionType: 'CARDIOVERT',
            sync: 'SYNC_ON',
            energy: { joules: 100 },
        });
        expect(s.med('ADENOSINE').status).toBe('INELIGIBLE');
    });

    it('AT15 unstable mono VT: 100 J, then 150 J after reassessment', () => {
        const u = pulse('MONO_VT', { stability: 'UNSTABLE' });
        const s = new Sim().assess(u);
        expect(s.rec.energy).toMatchObject({ joules: 100 });
        s.cardiovert(100);
        expect(s.state.phase).toBe('PULSE_REASSESS');
        expect(s.rec.interventionType).toBe('REASSESS');
        s.at(20).assess(u);
        expect(s.rec).toMatchObject({ energy: { joules: 150 }, sync: 'SYNC_ON' });
        expect(s.rec.requiredConfirmations).toContain('SYNC ON');
        expect(s.med('AMIODARONE').status).toBe('INELIGIBLE');
    });

    it('AT16 unstable AF: 200 J, no invented next value', () => {
        const u = pulse('AF', { stability: 'UNSTABLE' });
        const s = new Sim().assess(u);
        expect(s.rec.energy).toMatchObject({ joules: 200 });
        expect(s.med('ADENOSINE').status).toBe('INELIGIBLE');
        s.cardiovert(200).at(20).assess(u);
        expect(s.rec.energy).toMatchObject({ joules: 200, atProfileLimit: true });
    });

    it('AT17 sustained long QT torsades with pulse', () => {
        const s = new Sim().assess(pulse('POLY_VT', { sustained: 'YES', qt: 'LONG' }));
        expect(s.rec).toMatchObject({
            interventionType: 'DEFIB',
            sync: 'SYNC_OFF',
            energy: { kind: 'MAXIMUM_DEVICE_SETTING' },
        });
        expect(s.med('MAGNESIUM_SULFATE').status).toBe('REVIEW_REQUIRED');
        expect(s.med('AMIODARONE').status).toBe('INELIGIBLE');
    });

    it('AT18 polymorphic VT with normal QT', () => {
        const s = new Sim().assess(pulse('POLY_VT', { sustained: 'YES', qt: 'NORMAL' }));
        expect(s.rec.interventionType).toBe('DEFIB');
        expect(s.med('MAGNESIUM_SULFATE').status).toBe('INELIGIBLE');
    });

    it('AT19 stable slow AF, then unstable high-grade block', () => {
        const s = new Sim().assess(
            pulse('BRADY', { stability: 'STABLE', bradySubtype: 'AF_SLOW' })
        );
        expect(s.med('ATROPINE').status).toBe('INELIGIBLE');
        s.at(60).assess(
            pulse('AV_BLOCK', { stability: 'UNSTABLE', bradySubtype: 'COMPLETE_BLOCK' })
        );
        expect(s.rec.interventionType).toBe('PACING_ESCALATION');
        expect(s.rec.warnings.join()).toContain('three Atro');
        expect(s.has('EPINEPHRINE')).toBe(true);
    });

    it('AT20 no fourth Atro after 3 mg', () => {
        const u = pulse('BRADY', { stability: 'UNSTABLE', bradySubtype: 'SINUS' });
        const s = new Sim().assess(u);
        for (const t of [0, 200, 400]) s.at(t).assess(u).give('ATROPINE', 1);
        s.at(700).assess(u);
        expect(s.med('ATROPINE')).toMatchObject({
            status: 'INELIGIBLE',
            timing: 'Maximum reached',
        });
        expect(s.med('EPINEPHRINE')).toMatchObject({
            status: 'REVIEW_REQUIRED',
            dose: { rateMin: 2, rateMax: 10, rateUnit: 'mcg/min' },
        });
        expect(s.rec.interventionType).toBe('PACING_ESCALATION');
    });

    it('AT21 irregular wide tachycardia with pre-excitation', () => {
        const s = new Sim().assess(
            pulse('WIDE_UNKNOWN', {
                stability: 'UNSTABLE',
                regular: 'NO',
                flags: { ...pulse('AF').flags!, preexcitation: 'YES' },
            })
        );
        expect(s.rec.interventionType).toBe('EXPERT_REVIEW');
        expect(s.med('ADENOSINE').status).toBe('INELIGIBLE');
        expect(s.med('AMIODARONE')).toMatchObject({
            status: 'INELIGIBLE',
            contraindications: ['Pre-excitation'],
        });
    });

    it('AT22 PEA with suspected hyperkalemia keeps CPR and Epi', () => {
        const s = new Sim().assess(PEA);
        const before = s.rec;
        s.do({ kind: 'CAUSE', cause: 'POTASSIUM', evidence: 'SUSPECTED' });
        expect(s.rec.interventionType).toBe(before.interventionType);
        expect(s.rec.medications).toEqual(before.medications);
        expect(s.view.causeCards.map((c) => c.id)).toEqual([
            'HYPERK_ARREST_CALCIUM',
            'HYPERK_ARREST_BICARB',
        ]);
        expect(s.view.causeCards[0].status).toBe('DISABLED_PENDING_APPROVAL');
    });

    it('AT23 clock fault hides the Epi countdown but keeps history', () => {
        const s = new Sim().assess(PEA).give('EPINEPHRINE', 1).at(60);
        s.quality = 'RECONCILE';
        expect(s.med('EPINEPHRINE')).toMatchObject({ status: 'REVIEW_REQUIRED', ruleId: 'T04' });
        expect(s.view.clocks).toMatchObject({
            codeElapsedMs: null,
            rhythm: { state: 'UNRELIABLE' },
            epi: { state: 'UNRELIABLE' },
        });
        expect(s.view.counts.epiArrestDosesEpisode).toBe(1);
    });

    it('AT24 missing device profile shows no exact energy', () => {
        for (const id of ['DEVICE_NOT_IDENTIFIED', 'does-not-exist']) {
            const s = new Sim(id).assess(VF);
            expect(s.rec.interventionType).toBe('DEFIB');
            expect(s.rec.energy).toEqual({ kind: 'DEVICE_PROTOCOL_REQUIRED' });
        }
    });
});

describe('worked timeline (MA p.8)', () => {
    it('matches every row from minute 0 to 14', () => {
        const s = new Sim();
        const m = (min: number) => s.at(min * 60);
        const amio = () => s.med('AMIODARONE').status;
        const epi = () => s.med('EPINEPHRINE').status;
        s.assess(VF).shock(200);
        expect(epi()).toBe('INELIGIBLE');
        m(2).assess(VF).shock(250);
        expect(epi()).toBe('DUE');
        s.give('EPINEPHRINE', 1);
        m(4).assess(VF).shock(300);
        expect(epi()).toBe('WAIT');
        s.give('AMIODARONE', 300);
        m(5);
        expect(epi()).toBe('DUE');
        s.give('EPINEPHRINE', 1);
        m(6).assess(PEA);
        expect([epi(), amio()]).toEqual(['WAIT', 'INELIGIBLE']);
        m(8).assess(PEA);
        expect(epi()).toBe('DUE');
        s.give('EPINEPHRINE', 1);
        m(10).assess(VF).shock(300);
        expect(amio()).toBe('INELIGIBLE');
        m(11).give('EPINEPHRINE', 1);
        m(12).assess(VF).shock(300);
        expect(amio()).toBe('DUE');
        s.give('AMIODARONE', 150);
        m(14).assess(VF).shock(300);
        expect([epi(), amio()]).toEqual(['DUE', 'INELIGIBLE']);
        s.give('EPINEPHRINE', 1);
        expect(s.view.counts).toMatchObject({
            arrestDefibEpisode: 6,
            epiArrestDosesEpisode: 5,
            amioArrestMgEpisode: 450,
        });
        expect(
            effectiveEvents(s.ledger).events.every(
                (e) => !('plan' in e.payload) || !e.payload.plan.offPlan
            )
        ).toBe(true);
    });

    it('Epi at 2:20 is next due at 5:20 whatever the rhythm check', () => {
        const s = new Sim()
            .assess(VF)
            .shock(200)
            .at(120)
            .assess(VF)
            .shock(250)
            .at(140)
            .give('EPINEPHRINE', 1);
        s.at(240).assess(VF).shock(300);
        expect(s.at(319).med('EPINEPHRINE').status).toBe('WAIT');
        expect(s.at(320).med('EPINEPHRINE').status).toBe('DUE');
    });
});

it('same ledger, time and profile always give the same view', () => {
    const s = new Sim().assess(VF).shock(200).at(120).assess(VF);
    const copy = JSON.parse(JSON.stringify(s.ledger));
    const a = s.view;
    s.ledger = copy;
    expect(s.view).toEqual(a);
    expect(blankAssessment(VF).flags.asthma).toBe('UNKNOWN');
});
