# Architecture

```
src/
  domain/        Pure rules. No React, browser or storage imports
    types.ts       Inputs, events, state and recommendation types
    normalize.ts   Assessment to arrest, pulse or invalid
    replay.ts      Ledger to case state, including corrections
    commands.ts    Request validation and event creation
    profiles.ts    Protocol, device and stock profiles
    medications.ts Reference text for the library
    engine/        Energy, arrest drugs, pulse rules, causes, clocks
  data/          Encryption, IndexedDB, repositories, export
  application/   Session controller, case clock, React hooks
  features/      code, medications, causes, log, settings
  shared/        Labels, formatting and UI parts
tests/           domain, data, application and ui tests
```

## How a confirmation works

1. A form opens and creates one request ID.
2. `SessionController.submit` runs requests one at a time.
3. `buildDrafts` checks the request against the current case. Treatment that differs from the
   suggestion is accepted with a reason and a discrepancy flag.
4. The events are encrypted and saved in one transaction.
5. Only after the transaction completes does the screen change.

A repeated request ID is a duplicate and adds nothing. A ledger that changed in another tab is
refused and reloaded.

`deriveView(state, now, clockQuality)` is a pure function: the same ledger, time and profiles give
the same recommendation. Counts are never stored separately on screen; they come from the ledger.

## States

`ASSESS`, `ARREST_READY`, `ARREST_CPR`, `PULSE_READY`, `PULSE_REASSESS`, `ROSC`, `ENDED`.
Transitions are in `replay.ts` and follow MA p.18.

## Time

Case time follows the page's monotonic timer. The device clock is compared with it four times a
second. A difference over 2 seconds, a closed tab, or a reload gap over 15 seconds marks the clock
as unreliable. Timed prompts then stop until the clinician confirms how long ago the last reliable
entry was. Entries recorded meanwhile are shifted by the same correction. If they came from an
earlier page load, their time becomes unknown instead.

## Database

IndexedDB database `acls-code-leader`, schema version 1. Migrations are an ordered list in
`data/db.ts`. Record contents are encrypted; only the fields below are readable.

| Store | Key | Readable fields | Encrypted content |
| --- | --- | --- | --- |
| `events` | `id` | `caseId`, `seq` (unique together) | Full event. **The only source of truth** |
| `sessions` | `caseId` | `version`, `active` | Start, end flag, event count |
| `episodes` | `caseId` | none | Arrest episodes |
| `assessments` | `caseId` | none | Confirmed assessments |
| `treatments` | `caseId` | none | Electrical deliveries |
| `medications` | `caseId` | none | Doses and infusions |
| `reminders` | `caseId` | none | Clock anchors |
| `audit` | `caseId` | none | Event index with corrections and reasons |
| `protocolProfiles`, `deviceProfiles`, `stockProfiles` | `caseId` | none | Profiles as they were at session start |
| `settings` | `id` | none | Preferences |
| `keys` | `id` | none | Non-exportable AES-256 key |

The stores from `episodes` to `audit` are copies rebuilt with every save, in the same transaction.
The app never reads them to make a decision.

## Dependencies

No runtime packages were added to the starter. Development only: Vitest, jsdom, fake-indexeddb and
Testing Library.
