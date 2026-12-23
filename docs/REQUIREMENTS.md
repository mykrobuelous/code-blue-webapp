# Requirements

"MA" is the v1.1 Master Algorithm addendum. "PP" is the v1.0 project proposal.

## Project understanding

The app is a reference and recording aid for ACLS-trained staff in simulated adult in-hospital
resuscitation. The clinician supplies circulation, rhythm and context. The engine never reads an
ECG, diagnoses, prescribes or controls a device. Showing a card, a timer ending or a tab change
never counts as treatment: only a confirmed event changes history.

## Platform decision

The brief asked for Flutter and Android. The project owner then chose a browser app using the
React and TypeScript project already in this folder. Clinical requirements are unchanged.

| Brief | This build |
| --- | --- |
| Flutter and Dart | React 19, TypeScript, Vite, Tailwind |
| Riverpod | One session controller read with `useSyncExternalStore` |
| Encrypted SQLite, Secure Storage | IndexedDB with AES-GCM and a non-exportable browser key |
| Android app and APK | Installable offline web app. There is no APK |
| Boot ID | Not available in browsers. Any gap over 15 seconds asks for a clock check |
| Flutter Test | Vitest, Testing Library, manual checks in a real browser |

## Requirement breakdown

| Area | Requirement | Source |
| --- | --- | --- |
| Inputs | Tri-state safety answers, PEA derived, inconsistent input rejected | MA p.2 |
| Priority | Ordered decision tree, P0 to P4 | MA p.3 |
| State | Seven phases, append-only ledger, derived counts | MA p.4, p.18 |
| Arrest | Rules A01 to A09, single-use DEFIB authorization | MA p.5 |
| Energy | Profile-based steps, no extrapolation, never lowered automatically | MA p.6 |
| Arrest drugs | E01 to E04, M01 to M04 | MA p.7 |
| Pulse rhythms | Tachycardia, bradycardia, polymorphic VT | MA p.9, p.10 |
| Causes | Clinician selected, never based on time | MA p.11 |
| Preparation | Shown as unverified examples only | MA p.12 |
| Interface | One screen, 48 px targets, text with color, light mode | MA p.13, PP p.4, p.5 |
| Runtime | Actual times, reconciliation, crash recovery | MA p.14 |
| Guards | D01 to D08 | MA p.19 |
| Data | No identifiers, encryption, export | PP p.13, p.14 |

## Conflicts found and how they were settled

| Conflict | Decision |
| --- | --- |
| Touch target 44 dp (MA p.13) or 48 dp (PP p.5, brief) | 48 |
| ENDED is "read-only", but corrections apply in "any state" (MA p.18) | Only corrections are accepted after the end |
| `PEA` listed as a rhythm in the brief, derived in MA p.2 | The PEA button stores an organized rhythm with no pulse |
| No event type exists for reviews, causes, notes or infusion stop (MA p.4) | Added `REARREST_REVIEWED`, `DOSE_REVIEWED`, `CAUSE_NOTED`, `NOTE_ADDED`, `INFUSION_STOPPED` |

## Unresolved clinical requirements

Each needs a named clinical owner. The app takes the restrictive option until then.

| ID | Question | Current behavior |
| --- | --- | --- |
| U01 | Which defibrillator, energy steps and maximum? | Steps are labeled simulation examples. Polymorphic VT shows "MAX J" with no number |
| U02 | Is the 3 minute Epi interval approved? | Used, marked unapproved |
| U03 | Is the second Amio dose after the fifth DEFIB approved (UK convention)? | Used as MA AT06 requires, with a warning on the card |
| U04 | If 300 mg is given at or after the fifth DEFIB, when may 150 mg follow? | Review required until another DEFIB is recorded |
| U05 | May Amio be repeated in a new arrest after ROSC? | Review required, no dose shown |
| U06 | Amio policy when polymorphic VT or long QT occurred earlier in the arrest? | Review required, no dose shown |
| U07 | DEFIB energy at re-arrest? | DEFIB is shown at once. Energy waits for a clinician choice |
| U08 | Arrest dose, dilution and rate of MgSO4? | Disabled. Reference text only |
| U09 | Calcium in arrest, and the CalGluc rate and dilution? | Arrest order disabled. Conflicting rates are both shown |
| U10 | Bicarb toxicology pathway? | Disabled. Reference text only |
| U11 | Guidance for an unstable rhythm after ROSC? MA p.18 defines only re-arrest or end | Post-arrest view only, no rhythm treatment |
| U12 | What is one "episode" for the 3 mg Atro maximum? | Counted across the whole session |
| U13 | Which contraindications apply to Amio with a pulse? | Only QT risk is checked. The card says so |
| U14 | Energy for an unstable, unclassified wide rhythm? | Expert help and device protocol, no number |
| U15 | Actual stock for all seven drugs? | Every preparation says "not verified" |

## Unresolved technical and governance requirements

| ID | Item |
| --- | --- |
| G01 | Signed protocol bundles with approver roles (PP p.14) are not implemented. Profiles are versioned in source code |
| G02 | Agreed test phones, browsers and screen sizes |
| G03 | Regulatory class, privacy assessment and clinical safety owner |
| G04 | Hosting location and who controls releases |

## Development checklist

- [x] Phase 1: specification read, requirements, conflicts, architecture, schema
- [x] Phase 2: dashboard, assessment, cards, library, log, settings
- [x] Phase 3: state machine, timers, ledger, encrypted storage, recovery
- [x] Phase 4: decision rules, guards, profiles, unresolved rules disabled
- [x] Phase 5: automated tests, offline check, phone and tablet layout
- [x] Phase 6: production build, installation steps, documents
- [ ] Test on real Android and iOS devices
- [ ] Screen reader test with a real user
- [ ] Clinical, pharmacy and biomedical review
- [ ] Observed simulation sessions with code leaders and nurses
