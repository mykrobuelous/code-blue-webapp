# Traceability matrix

"Passed" means an automated test ran and passed on 2026-12-23. See [TEST_REPORT.md](TEST_REPORT.md).
Test files are under `tests/`. "acceptance", "rules", "storage", "session" and "ui" name the files.

## Acceptance scenarios (MA p.16, p.17)

| Requirement | Implementation | Test | Status |
| --- | --- | --- | --- |
| AT01 to AT03, AT07, AT08, AT10 | `normalize.ts`, `engine/arrestMeds.ts` | acceptance, same IDs | Passed |
| AT04 to AT06 | `engine/arrestMeds.ts` | acceptance, same IDs | Passed |
| AT09, AT22 | `engine/causes.ts` | acceptance, same IDs | Passed |
| AT11 | `replay.ts`, `commands.ts` | acceptance AT11 | Passed |
| AT12 | `replay.ts`, `engine/energy.ts` | acceptance AT12, rules "re-arrest" | Passed |
| AT13 to AT21 | `engine/pulse.ts` | acceptance, same IDs | Passed |
| AT23 | `application/clock.ts`, `session.ts` | acceptance AT23, session | Passed, reboot simulated |
| AT24 | `profiles.ts`, `engine/energy.ts`, `OrderDetails.tsx` | acceptance AT24, ui AT24 | Passed |
| Worked timeline, MA p.8 | Whole engine | acceptance "worked timeline" | Passed |

## Rules and safety

| Requirement | Implementation | Test | Status |
| --- | --- | --- | --- |
| Input contract, MA p.2 | `normalize.ts` | rules "normalization" | Passed |
| Hard invariant: only events change history, MA p.3 | `replay.ts` | rules, ui "selecting changes nothing" | Passed |
| State transitions, MA p.18 | `replay.ts` | rules "state transitions" | Passed |
| Energy rules, MA p.6 | `engine/energy.ts` | rules "energy" | Passed |
| E01 to E04, M01 to M04, MA p.7 | `engine/arrestMeds.ts` | acceptance, rules | Passed |
| D01 to D08, MA p.19 | `engine/pulse.ts`, `commands.ts` | rules "pulse medication guards" | Passed |
| Corrections keep originals, MA p.4 | `replay.ts` | rules "corrections and clock", ui | Passed |
| T01 to T04 clocks, MA p.14 | `application/clock.ts` | session "time and recovery" | Passed |
| T08 save failure, MA p.14 | `application/session.ts` | session, ui | Passed |
| Deterministic output, MA p.15 | `engine/index.ts` | acceptance "same ledger" | Passed |

## Product requirements (PP p.7)

| Requirement | Implementation | Test | Status |
| --- | --- | --- | --- |
| F01 Offline start, no sign-in | `sw.template.js`, `App.tsx` | Browser check with server stopped | Checked by hand |
| F02, F03 Entry and context | `features/code/AssessmentPanel.tsx` | ui "asks only relevant questions" | Passed |
| F04 Action cards | `InterventionCard.tsx`, `MedicationCard.tsx` | ui "dashboard" | Passed |
| F05 Confirmed treatment | `features/code/dialogs/` | ui, session | Passed |
| F06, F07 Reassessment and clocks | `Timers.tsx`, `engine/index.ts` | ui, acceptance | Passed |
| F08 Medication history | `engine/index.ts` | rules, acceptance | Passed |
| F09 Protocol and device profile | `profiles.ts` | session "locks profiles" | Partly met: profiles are not signed |
| F10 Reversible causes | `CausesDialog.tsx`, `engine/causes.ts` | rules "causes" | Rules passed, panel not automated |
| F11 ROSC and end | `FlowDialogs.tsx` | ui "ROSC", "New code" | Passed |
| F12 Audit and export | `LogScreen.tsx`, `data/export.ts` | ui, storage | Passed |
| F13 Alerts | `application/effects.ts` | ui "signals once" (vibration) | Partly tested: not on a device |
| F14 Help and fallback | `SettingsScreen.tsx` | none | Partly met: sources are listed without links, no practice cases |
| Encryption, no identifiers, PP p.14 | `data/crypto.ts` | storage "encrypted repository" | Passed |
| Speed targets, PP p.14 | whole app | Browser measurement | Met on PC, phones not tested |
| Accessibility, PP p.5 | `shared/ui/` | Touch size and larger text by hand | Partly checked |
