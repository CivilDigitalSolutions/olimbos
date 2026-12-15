# Training & Development (demo)

A working demo of a training, qualifications, skills allowance and probationer development app. It runs entirely in the browser with made-up sample data. There is no server, no account and no sign-in.

It is published to GitHub Pages from the `main` branch, in the same way as the Data Mapper and Duty Planning demos.

> **Every person, course, provider, rate and rule in this demo is made up.** Rule values the requirements leave open are marked **Placeholder** wherever they are used. Sample lists, such as skills frameworks and policing tasks, are marked **Sample**. Both can be changed live under **Settings**.

## What it shows

| Area | Requirements | In the demo |
|---|---|---|
| Courses | TRN-04 to 07 | Course register with provider, delivery method, hours and the qualifications each course grants. Search and filter by name, category, provider, delivery, session dates and expiry. |
| Sessions and booking | TRN-76 to 83, TRN-08/09 | Several sessions per course, each with location, instructor, capacity and costs. Officers can be booked one at a time or as a whole team. Before a booking is confirmed, the app checks prerequisites and clashes with rest days, nights, leave and other training. Bookings become `TRG` duties for timesheets. Sessions can be cancelled or moved with their history kept, and officers and managers are told. |
| Attendance and evidence | TRN-10 to 13, TRN-81 | Outcome (attended, completed, failed, cancelled, did not attend) and hours. Certificates are uploaded, then verified or rejected. |
| Evaluation | TRN-14 to 18 | Standard questions on a five-point scale, answered anonymously or not (a setting). Negative feedback is flagged automatically to the Training Manager, and each course has a statistics summary. |
| Qualifications | TRN-19 to 27, TRN-84 to 90 | Approval workflow and expiry tracking with notifications. Awards can be renewed, suspended, withdrawn or reinstated, with the full history kept. Qualifications can be awarded without a course. Armed Response is recorded only, because it is assessed outside the app. |
| Skills matrix | TRN-22, 23, 87 to 90 | Separate frameworks for Constables and Sergeants. Each level is reached through rules of the form "at least N of these qualifications". The matrix shows what an officer needs for the next level, records progression decisions with their history, and flags when a lapsed qualification affects a level already held. |
| Allowances | TRN-01, 02, 28 to 32, 37, 40 | A day-by-day engine handles TACOS and probation eligibility, pro-rata, sickness suspension, removal after continuous ineligibility, restoration and the cap. Each figure comes with an explanation of how it was worked out. CivHR has a read-only view and an Excel (.xlsx) payment export. |
| People | TRN-35, 96 | One **People** list and one record for everyone: police officers (by rank) and police staff (by pay band). Everyone is **Substantive** or a **Probationer**. Officers on probation follow the PDP. Police staff probation is a fixed period (placeholder length); their line manager or the Training Manager confirms when it is complete. Filter by type, status, rank or band, team and acting up. |
| Acting up | Not in TRN list | Officers can act up into a higher rank, and staff into a higher band, for a dated or open-ended period. Each period has a reason, who approved it, and its history (including ending early). Acting up shows on the People list and the person's record. Long or open-ended acting up is flagged for review. The CivHR export has an Acting up sheet for acting pay. Placeholder rule: whether the skills allowance keeps being paid or pauses while an officer acts up. |
| Probationers (PDP) | TRN-42 to 69 | Intakes, with tutor and supervisor assignments and their history. Configurable stages, with progression approvals that are blocked while requirements are outstanding. Probationers can be extended or concluded. Policing tasks have evidence with versions, attachments and competencies, plus an accept / return / reject workflow and competence sign-off once enough evidence is accepted. Reviews pass through three steps (probationer → tutor/supervisor → Training Team) and overdue reviews are flagged. Action plans and probation boards are included. |
| Exams | TRN-70 to 75 | Exams for an intake or for individual officers. Grading can be percentage, numerical, pass/fail or competency. Academic averages count only the exams flagged as contributing. Re-sits keep earlier attempts, and repeated failures are escalated. |
| Budget | TRN-91 to 95 | Annual allocation, with estimated, committed and actual costs per session and the remaining balance. Expenditure is broken down by officer, course, provider and category, with an Excel export. |
| Access | TRN-97, 98 | Officers see their own records. Tutors and supervisors see the people assigned to them. Formal decisions are limited to the Training Manager. |
| Records | TRN-03, 99 to 103 | Audit log, legacy IDs on migrated PRS-PDP records, retention rules, a printable officer history, and the Training Manager dashboard. |

### Demo controls

- **Viewing as** (top of every page): switch between the eight roles at any time. The roles are officer, probationer, tutor, supervisor, Training Manager, Training Team, CivHR and administrator.
- **Settings › Placeholder rules**: every open rule, with its requirement ID. Change a rule and every screen updates. Tick **Confirmed** to remove its placeholder tags. You can also set a **demo date** to show expiry, pro-rata and removal over time.
- **Settings › Onboard new joiners › One person**: a step-by-step set-up for a new recruit (Probationer) or a transferee (Substantive). It creates their record, PDP, review schedule, prior qualifications, induction bookings and welcome notifications, then lets you switch straight to them.
- **Settings › Onboard new joiners › Bulk upload (CSV)**: download the template, fill it in a spreadsheet and save as CSV, or use **Try a sample file**. Every row is checked first (duplicate or unknown staff numbers, dates, status, intake, tutor). Then the good rows are created in one go, and probationers who ask for a `new` intake with the same start date share one intake.
- **Appearance** (Settings, top right): Match my device, Light or Dark. It is kept in the browser and not cleared by Reset demo data.
- **People**: police officers and police staff, each Substantive or Probationer. Try Taylor Evans (staff, acting up a band), Jesse Nolan (staff on probation; switch to Taylor Evans to confirm it), Alex Morgan (acting Sergeant) and Chris Taylor (open-ended acting Inspector, flagged for review).
- **Picking a person**: every drop-down that picks a person (Viewing as, line manager, tutor, supervisor, action owner, adding a demo user) is searchable. Type part of a name, staff number or team, then use the arrow keys and Enter, or click.
- **Search**: every list of officers has a search box (officer list, allowances, PDP, attendees, booking and exam dialogs, qualification queues, reports, team lists and demo users).
- **Settings › Configuration**: frameworks and rates, qualifications, programme stages, policing tasks, competencies, evaluation questions, retention rules and the rota pattern.
- **Reset demo data** puts the samples back. Data lives only in the browser that is using the demo.

## In production

This demo is deliberately free of any one platform. In a live build:

- Officer details would come from the existing officer profile table (TRN-96).
- Duties would be read from and written to the timesheets / Duty Planning system (TRN-38).
- Documents would go to a governed document store (TRN-12).
- People would sign in with their organisation account, and their role would come from group membership.

All of these can be reached from a custom web app (Dataverse, for example, has a Web API) or from a low-code build.

## Running it locally

```sh
npm start            # serves the folder at http://localhost:8080
npm install          # once, for the tests
npm test             # unit tests for the rules engine and Excel writer
npm run test:e2e     # browser tests: every screen for every role, main flows, accessibility
```

## Publishing

`.github/workflows/pages.yml` runs all the tests on every push and pull request. When everything passes on `main`, it publishes the site to GitHub Pages.

One-off set-up in the repository: **Settings › Pages › Build and deployment › Source: GitHub Actions**.
