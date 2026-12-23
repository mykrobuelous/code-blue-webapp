# Safety and limitations

## Boundary

Simulation and training only. This software has had no clinical validation, regulatory review,
independent verification or usability study. There is no patient-use mode, and the simulation label
cannot be turned off.

## Controls in place

| Hazard | Control |
| --- | --- |
| Selection mistaken for treatment | Separate confirm step. Selections change nothing |
| Double tap | One request ID per form, checked again in the database |
| Repeat shock on old information | Each assessment authorizes one delivery |
| Reminder mistaken for a dose | Timers only display. Doses are timed from the actual record |
| Missing safety answer | Treated as unknown, which leads to review |
| Invented energy or preparation | "Device protocol required" and "Preparation not verified" |
| Lost or unreliable time | Clear warning, timed prompts stop, history kept |
| Failed save | "NOT RECORDED" warning. The screen does not change |
| One screen crashes | Timers and other tabs keep working |
| Rules change mid-session | Profiles locked. App updates wait until all tabs close |

## Known limitations

- **Alerts may not sound in the background.** Browsers slow or stop hidden pages. Reminders are
  recalculated when the page is visible again, but may not have sounded.
- **Sleep can trigger a clock check.** Some devices pause the page timer during sleep, which looks
  the same as a clock change. The app asks instead of guessing.
- **A small clock change during a quick reload can be missed.** A forward change of up to 15 seconds
  within that gap cannot be told apart from the reload itself.
- **Encryption protects stored files, not an unlocked browser profile.** The key is in the same
  browser and cannot be exported by scripts, but anyone using that profile can open the app.
- **The browser may delete stored data**, for example when site data is cleared or storage is low.
  Export sessions that matter.
- **There is no login.** Every event has the same simulation user.
- **HTTPS or localhost is required** for saving and offline use.
- **Stopped infusions count the full ordered amount**, because the delivered amount is unknown.

Keep a paper ACLS reference and paper record available in every simulation.
