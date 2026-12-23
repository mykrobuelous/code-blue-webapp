# Clinical rules as implemented

**For clinical review. Nothing here is approved.** Values come from the supplied specification.
Rule IDs without an MA number were assigned here for tracing.

## Assessment

| Rule | Condition | Result |
| --- | --- | --- |
| N00 | Not an adult | Specialist protocol, no dose |
| N02 | Pulse with VF or asystole | Reassess now |
| N03 | Pulse uncertain, arrest criteria not met | Reassess now, basic life support guidance |
| N04 | Stability unknown where it matters | Ask, no treatment |
| MA p.2 | Uncertain pulse, unresponsive, abnormal breathing | Treated as arrest |
| MA p.3 | Uncertain pulse during an active arrest | Stays in arrest |

## Arrest

| Rule | Condition | Result |
| --- | --- | --- |
| A02 | VF or pulseless VT, fresh assessment | DEFIB, SYNC OFF, then CPR |
| A03 | Pulseless polymorphic VT, unless marked as not sustained | DEFIB at the device maximum |
| A04, A05 | Asystole, PEA | CPR, no DEFIB, Epi eligible at once |
| A06 | Rhythm not classified | CPR, identify, expert help |
| A07, A08 | CPR cycle | Continue, then reassess after 120 seconds. Earlier checks are allowed |
| A09 | Pulse recorded during arrest | Ask to confirm ROSC. Never assumed |
| E01 | First PEA or asystole | Epi 1 mg due |
| E02 | Second DEFIB | Epi 1 mg due after delivery |
| E03, E04 | 180 seconds from the last actual dose | Due, or wait. One prompt, no catch-up |
| M01 | VF or pulseless VT, three DEFIB attempts, no Amio | 300 mg |
| M02 | Exactly 300 mg given, five DEFIB attempts | 150 mg |
| M03 | 450 mg or more, PEA, asystole or torsades | None |
| M04 | Polymorphic VT or long QT in this arrest | Review |

DEFIB simulation steps: 200, 250, 300 J. The app never suggests less than the last delivered energy.

## With a pulse

| Rule | Condition | Intervention | Medication |
| --- | --- | --- | --- |
| P01 | Sinus tachycardia | Treat the cause | None |
| P02, D01, D02 | Stable regular SVT | Vagal maneuvers | Adenosine 6 mg, then 12 mg after 60 seconds and a new assessment |
| P03 | Unstable regular SVT | CARDIOVERT 100, 150, 200 J | No automatic prompt |
| P04, D06 | Stable monomorphic VT | Expert help | Amio 150 mg over 10 minutes if QT risk is "No" |
| P05 | Unstable monomorphic VT | CARDIOVERT 100, 150, 200 J | No arrest bolus |
| P06 | Stable AF or flutter | Expert control | Not routine |
| P07 | Unstable AF or flutter | CARDIOVERT 200 J, no invented next step | No Adenosine |
| P08 | Wide irregular, pre-excited or unknown | Urgent expert help | Adenosine and Amio blocked |
| P09 | Stable regular wide rhythm | Expert help | Adenosine only by clinician decision |
| P10 | After any delivery | New assessment needed | None until then |
| V01 | Sustained polymorphic VT | DEFIB at the device maximum | MgSO4 review if long QT. No Amio |
| V03 | Not sustained now | Expert help | MgSO4 1 to 2 g reference if long QT |
| B01 | Stable bradycardia | Observe | No Atro |
| B02, D03, D04 | Unstable sinus, junctional, slow AF, Mobitz I | Pacing escalation | Atro 1 mg, repeat after 180 seconds and a new assessment, maximum 3 mg |
| B03, D05 | Unstable high-grade block or escape | Pacing escalation, no wait for three doses | Atro review. Epi 2 to 10 mcg per minute review |
| B04 | Transplant or suspected toxicity | Pacing escalation | No Atro. Epi infusion review |

## Unknown answers and unusual records

- An unknown safety answer gives "Review", never "No".
- A dose outside the suggestion (D08) or with an unknown time (T05) stops further timed prompts for
  that drug until it is reviewed or corrected.
- After re-arrest (T07), CPR and DEFIB show at once. Routine drugs wait for a review of earlier doses.

Open clinical questions are in [REQUIREMENTS.md](REQUIREMENTS.md#unresolved-clinical-requirements).
