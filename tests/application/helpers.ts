import { CaseClock, type ContinuityStore } from '@/application/clock';
import { SessionController } from '@/application/session';
import { blankAssessment } from '@/domain/normalize';
import type { SessionRepository } from '@/data/repository';
import type { AssessmentInput } from '@/domain/types';

/** Wall clock and page timer that can be moved separately. */
export class FakeTime {
    w = 1_800_000_000_000;
    m = 0;
    wall = () => this.w;
    monotonic = () => this.m;
    advance(seconds: number) {
        this.w += seconds * 1000;
        this.m += seconds * 1000;
    }
}

export class FakeStore implements ContinuityStore {
    data = new Map<string, string>();
    getItem = (k: string) => this.data.get(k) ?? null;
    setItem = (k: string, v: string) => void this.data.set(k, v);
}

let runs = 0;
/** Opens the app as a new page load over existing storage. */
export const boot = async (
    openRepo: () => Promise<SessionRepository>,
    time: FakeTime,
    store: ContinuityStore | null
) => {
    const run = ++runs;
    let n = 0;
    const c = new SessionController(
        openRepo,
        new CaseClock(`run-${run}`, time, store),
        () => `r${run}-${++n}`
    );
    await c.init();
    return c;
};

let requests = 0;
export const req = () => `req-${++requests}`;

export const assess = (
    c: SessionController,
    input: Pick<AssessmentInput, 'circulation' | 'rhythm'> & Partial<AssessmentInput>,
    id = req()
) =>
    c.submit(id, {
        kind: 'ASSESS',
        input: blankAssessment(input),
        actualAt: c.clock.now(),
        cprInProgress: true,
    });

export const epi = (c: SessionController, id = req(), actualAt: number | null = c.clock.now()) =>
    c.submit(id, {
        kind: 'DRUG',
        drug: 'EPINEPHRINE',
        dose: 1,
        unit: 'mg',
        route: 'IV',
        indication: 'Cardiac arrest',
        actualAt,
    });

export const epiCard = (c: SessionController) =>
    c.view()!.recommendation.medications.find((m) => m.drug === 'EPINEPHRINE')!;
