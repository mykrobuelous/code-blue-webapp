# ACLS Code Leader

A rhythm-first ACLS training app that runs in the browser and works offline.

**Simulation only. Not clinically validated, not approved, and never for patient care.**

A clinician confirms what they see and what was actually delivered. A deterministic rules engine
shows the next simulated intervention, medication eligibility, timers and the reason. Everything
is recorded in an append-only log, encrypted in the browser.

## Run it

Needs Node.js 24 (the version used here) and npm.

| Task | Command |
| --- | --- |
| Install packages | `npm install` |
| Development server | `npm run dev` |
| Tests | `npm test` |
| Type check | `npm run typecheck` |
| Lint | `npm run lint` |
| Production build | `npm run build` |
| Serve the build | `npm run preview` |

## Install on a phone or tablet

1. Run `npm run build` and host the `dist` folder on any static **HTTPS** site, at the root path.
2. Open it once while online.
3. Use the browser's "Add to Home screen" or "Install app" option.

After that first load it works with no network. Plain `http://` on a local network address does not
work fully: browsers allow encryption and offline support only on HTTPS or `localhost`.

An update is used only after every open tab of the app is closed, so rules never change mid-session.

## Documents

- [Requirements, checklist and unresolved questions](docs/REQUIREMENTS.md)
- [Architecture and database schema](docs/ARCHITECTURE.md)
- [Clinical rules as implemented](docs/CLINICAL_RULES.md)
- [Safety and limitations](docs/SAFETY_LIMITATIONS.md)
- [Traceability matrix](docs/TRACEABILITY.md)
- [Test report](docs/TEST_REPORT.md)
- [Changelog](CHANGELOG.md)

The specification is `ACLS_Full_Project_Proposal_With_Master_Algorithm.pdf`. Where its two parts
conflict, the v1.1 Master Algorithm addendum wins.
