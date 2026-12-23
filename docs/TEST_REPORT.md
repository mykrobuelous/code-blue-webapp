# Test report

Run on 2026-12-23, Windows 11, Node 24.11.0, app version 0.1.0.

## Automated

`npm test`: **157 passed, 0 failed.** Type check, lint and production build: no errors.

| File | Tests | Covers |
| --- | --- | --- |
| `tests/domain/acceptance.test.ts` | 27 | AT01 to AT24, worked timeline, determinism |
| `tests/domain/rules.test.ts` | 90 | Every rhythm, guards, energy, transitions, re-arrest, corrections |
| `tests/data/storage.test.ts` | 8 | Encryption, duplicates, tampering, migrations, export |
| `tests/application/session.test.ts` | 14 | Double taps, failed saves, two tabs, reload, clock changes |
| `tests/ui/app.test.tsx` | 18 | Main flows through the interface |

Storage tests use an in-memory IndexedDB, and interface tests use a simulated page. Process kill
and reboot are simulated by restarting the app over the same storage.

## Checked by hand in a Chromium browser

| Check | Result |
| --- | --- |
| Production build reloaded with its server stopped | App and active session loaded |
| Reload in the same tab | Timing continued |
| Same session opened in a new tab | History restored, clock check requested, then resumed |
| 375 by 812 | Clocks, inputs and DEFIB record button visible together |
| 360 by 740 | No sideways scrolling seen. Record button needs a short scroll |
| 768 by 1024, and larger text at 375 wide | Usable. Larger text needs scrolling |
| Touch targets on the Code screen | None under 48 px |

## Performance on this PC

| Target | Measured |
| --- | --- |
| Offline launch within 3 seconds | First content after 264 ms |
| Recommendation within 200 ms | 1 to 5 ms from tap to saved and shown, 21 samples |

These are desktop numbers. The targets apply to agreed test phones, which have not been tested.

## Bugs found and fixed during testing

- Newer Chrome returns a Promise from `scrollTo`, which crashed the app on load. The simulated page
  had hidden this; it now behaves the same way.
- A failure in one screen blanked the whole app. Failures are now contained to that screen.

## Not tested

Real phones or tablets, Safari and Firefox, real reboot or power loss, screen readers, measured
color contrast, sound and vibration on a device, long sessions on battery, and any use by clinicians.
