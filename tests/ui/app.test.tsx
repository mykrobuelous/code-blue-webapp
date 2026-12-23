// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { ControllerContext } from '@/application/context';
import type { SessionController } from '@/application/session';
import { createMemoryRepository } from '@/data/memoryRepository';
import type { SessionRepository } from '@/data/repository';
import { FakeStore, FakeTime, boot } from '../application/helpers';

let time: FakeTime;
let c: SessionController;
const user = userEvent.setup();

beforeAll(() => {
    // jsdom has no modal dialogs. Only open and close state is needed here.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
        this.open = false;
    };
    // Newer Chrome returns a Promise here, which must not leak out of an effect.
    window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo;
});
const mount = async (repo: SessionRepository = createMemoryRepository()) => {
    time = new FakeTime();
    c = await boot(async () => repo, time, new FakeStore());
    render(
        <ControllerContext value={c}>
            <App />
        </ControllerContext>
    );
};
beforeEach(() => mount());
afterEach(cleanup);

const tap = (name: string | RegExp) => user.click(screen.getByRole('button', { name }));
const inDialog = () => within(screen.getByRole('dialog'));
const tapIn = (name: string | RegExp) => user.click(inDialog().getByRole('button', { name }));
const wait = (seconds: number) =>
    act(async () => {
        time.advance(seconds);
        document.dispatchEvent(new Event('visibilitychange'));
    });
const meds = () => screen.getByRole('region', { name: 'Medications' });
const action = () => screen.getByRole('region', { name: 'Intervention' });
const timers = () => screen.getByRole('group', { name: 'Timers' });
const ledger = () => c.getSnapshot().ledger.map((e) => e.type);

const vfAndShock = async () => {
    await tap('No pulse');
    await tap('VF');
    await tap(/confirm/i);
    await tap('Record delivery');
    await tapIn(/Confirm 200 J delivered/);
};

describe('dashboard', () => {
    it('always shows the simulation label and three timers', async () => {
        for (const tab of ['Medications', 'Event log', 'Settings', 'Code']) {
            await tap(tab);
            expect(screen.getByText('SIMULATION ONLY')).toBeTruthy();
            expect(timers().textContent).toMatch(/Code time.*Rhythm check.*Next Epi/);
        }
        expect(ledger()).toEqual([]);
    });

    it('selecting changes nothing until confirmed', async () => {
        await tap('No pulse');
        await tap('VF');
        expect(ledger()).toEqual([]);
        expect(screen.queryByRole('region', { name: 'Intervention' })).toBeNull();
        await tap('Start session and confirm');
        expect(ledger()).toEqual(['START_CASE', 'ASSESS_CONFIRMED']);
        expect(action().textContent).toMatch(/DEFIB #1.*200 J.*Simulation example.*SYNC OFF/);
    });

    it('records DEFIB once, starts the CPR clock and asks for reassessment at 2 min', async () => {
        await vfAndShock();
        expect(ledger()).toEqual([
            'START_CASE',
            'ASSESS_CONFIRMED',
            'DEFIB_DELIVERED',
            'CPR_STARTED',
        ]);
        expect(action().textContent).toContain('CONTINUE CPR');
        await wait(119);
        expect(timers().textContent).toContain('00:01');
        await wait(1);
        expect(timers().textContent).toContain('DUE');
        expect(action().textContent).toContain('CHECK RHYTHM');
        expect(ledger()).toHaveLength(4);
    });

    it('PEA: Epi due, route required, then counts down from the actual dose', async () => {
        await tap('No pulse');
        await tap('PEA');
        await tap(/confirm/i);
        await tap('Record CPR started');
        expect(meds().textContent).toContain('DUE NOW');
        await tap('Record EPI');
        const confirm = inDialog().getByRole('button', {
            name: 'Confirm 1 mg given',
        }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        await tapIn('IO');
        await user.dblClick(confirm);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(ledger().filter((t) => t === 'DRUG_GIVEN')).toHaveLength(1);
        await wait(60);
        expect(meds().textContent).toContain('WAIT 02:00');
    });

    it('asks only relevant questions', async () => {
        await tap('With pulse');
        await tap('SVT');
        expect(screen.queryByText('Asthma or bronchospasm?')).toBeNull();
        await tap('No, stable');
        expect(screen.getByText('Asthma or bronchospasm?')).toBeTruthy();
        await tap('Unsuccessful');
        await tap(/No to all 5/);
        await tap(/Start session/);
        expect(meds().textContent).toMatch(/ADENO.*DUE NOW.*6 mg/);
        await tap('No pulse');
        expect(screen.queryByText('Is the rhythm compromising perfusion?')).toBeNull();
    });

    it('an off-plan drug needs a reason and is flagged', async () => {
        await vfAndShock();
        await tap('Record event');
        await tapIn('Epinephrine');
        await user.type(inDialog().getByLabelText(/Actual dose given/), '1');
        await tapIn('IV');
        const confirm = inDialog().getByRole('button', {
            name: /Confirm 1 mg given/,
        }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        await tapIn('Team leader decision');
        await user.click(confirm);
        expect(c.getSnapshot().ledger.at(-1)).toMatchObject({
            reason: 'Team leader decision',
            payload: { plan: { offPlan: true } },
        });
        expect(screen.getByRole('button', { name: 'Review prior dose' })).toBeTruthy();
    });

    it('tabs keep the session and the unconfirmed selection', async () => {
        await vfAndShock();
        await tap('Asystole');
        await tap('Settings');
        await tap('Code');
        expect(screen.getByRole('button', { name: /Asystole/ }).getAttribute('aria-pressed')).toBe(
            'true'
        );
        expect(action().textContent).toContain('CONTINUE CPR');
    });

    it('ROSC stops prompts and re-arrest asks for a review', async () => {
        await vfAndShock();
        await tap('Confirm ROSC');
        await tapIn(/confirm ROSC/);
        expect(meds().textContent).toContain('Routine arrest prompts are off.');
        await tap('Record re-arrest');
        expect(action().textContent).toContain('CPR AND ASSESS');
        await tap('Review earlier treatment');
        await tapIn(/Resume/);
        await tapIn(/At least the last 200 J/);
        await tapIn('Confirm review');
        expect(ledger().at(-1)).toBe('REARREST_REVIEWED');
    });

    it('shows when an entry could not be saved', async () => {
        cleanup();
        const memory = createMemoryRepository();
        await mount({ ...memory, append: () => Promise.reject(new Error('full')) });
        await tap('No pulse');
        await tap('PEA');
        await tap(/confirm/i);
        expect(screen.getAllByRole('alert').some((a) => /NOT recorded/i.test(a.textContent!))).toBe(
            true
        );
        expect(ledger()).toEqual([]);
    });

    it('contains a failing screen and keeps timers and tabs working', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await vfAndShock();
        vi.spyOn(c, 'lastCertainEvent').mockImplementation(() => {
            throw new Error('boom');
        });
        vi.spyOn(c, 'listSessions').mockImplementation(() => {
            throw new Error('boom');
        });
        await tap('Event log');
        expect(screen.getByRole('alert').textContent).toContain('This screen failed.');
        expect(timers().textContent).toContain('02:00');
        await tap('Code');
        expect(action().textContent).toContain('CONTINUE CPR');
    });

    it('hides due times while the clock is unreliable and recovers after a check', async () => {
        await vfAndShock();
        await act(async () => {
            time.w += 3_600_000;
            document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(timers().textContent).toContain('Uncertain');
        await tap('Check clock');
        await tapIn(/App timer says/);
        await tapIn('Confirm elapsed time');
        expect(timers().textContent).not.toContain('Uncertain');
    });
});

describe('other screens', () => {
    it('medication library lists seven drugs, searches and never records', async () => {
        await tap('Medications');
        expect(document.querySelectorAll('main details')).toHaveLength(7);
        expect(screen.getAllByText('Preparation not verified.').length).toBeGreaterThanOrEqual(7);
        await user.type(screen.getByRole('searchbox'), 'torsades');
        expect(document.querySelectorAll('main details')).toHaveLength(1);
        expect(ledger()).toEqual([]);
    });

    it('AT24 hides example preparations when the stock is not identified', async () => {
        await tap('Medications');
        expect(screen.getByRole('main').textContent).toContain('97 mL D5W');
        await act(
            async () => void (await c.updateSettings({ stockProfileId: 'STOCK_NOT_IDENTIFIED' }))
        );
        const text = screen.getByRole('main').textContent!;
        expect(text).not.toMatch(/97 mL|46 mL|600 mL per hour/);
        expect(text).toContain('Pharmacy protocol required.');
    });

    it('voiding from the log keeps the original visible', async () => {
        await vfAndShock();
        await tap('Event log');
        await tap(/Correct: DEFIB 200 J/);
        await tapIn('It did not happen');
        await tapIn('Entered by mistake');
        await tapIn('Add correction');
        const log = screen.getByRole('main').textContent!;
        expect(log).toContain('Correction: entry voided');
        expect(log).toMatch(/DEFIB 200 J, SYNC OFF.*Voided/);
        expect(c.view()!.counts.arrestDefibEpisode).toBe(0);
    });

    it('locks profiles during a session', async () => {
        await vfAndShock();
        await tap('Settings');
        expect(
            (screen.getByRole('group', { name: 'Device profile' }) as HTMLFieldSetElement).disabled
        ).toBe(true);
        expect(
            (screen.getByRole('button', { name: /End the session to delete/ }) as HTMLButtonElement)
                .disabled
        ).toBe(true);
    });

    it('New code ends the old session only after a reason', async () => {
        await vfAndShock();
        await tap('New code');
        await tapIn('Scenario complete');
        await tapIn('End and open a new code');
        expect(ledger()).toEqual([]);
        expect(await c.listSessions()).toMatchObject([{ ended: true }]);
    });

    it('interface copy has no slash or dash characters', async () => {
        const check = () => expect(document.body.textContent).not.toMatch(/[\u2013\u2014]|\w\/\w/);
        await vfAndShock();
        for (const tab of ['Code', 'Medications', 'Event log', 'Settings']) {
            await tap(tab);
            check();
        }
    });
});

it('signals once per due reminder and records nothing', async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    await c.updateSettings({ vibration: true });
    await vfAndShock();
    await wait(121);
    await wait(30);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(ledger()).toHaveLength(4);
});
