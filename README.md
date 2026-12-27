# sponsorship

MISMO Sponsorship Portal, at resources.mismo.org/sponsorship/. Its records live in the private
sponsorship-data repo and are reached only through MISMO's save relay (project key "sponsorship").
The public prospectuses that feed it are in the Sponsorship-Prospectus repo.

| File | What it is |
| --- | --- |
| `index.html` | The portal. |
| `practice.js` | The practice copy. Without `?practice` in the address it does nothing. |
| `practice-data.json` | Made-up test data for the practice copy and the checks. Every company and person in it is fictional. |
| `tests/checks.js` | Automated checks of the portal and all the prospectuses. |
| `tests/fixtures/` | Made-up copies of other systems' files the checks read (the website's sponsor list). |
| `tests/apply-catalog.js` | Carries the price list onto every page (see below). |
| `.github/workflows/checks.yml` | Checks and Publish: runs the checks on GitHub after every change and every Monday, and puts a change on main live only when every check passes (see below). |
| `tests/background.js` | Opens the portal every hour, so its background work happens without anyone opening it (see below). |
| `DATA-INVENTORY.md` | One-page inventory of the personal data the portal holds, for the data-retention rule (spon-inventory, Dec 12, 2026). |
| `tools/member360-feed.js` | Makes the read-only list Member 360 reads (see below). Checked by `tests/feed-check.js` (part of the checks). |

## Accessibility scan (spon-a11y, December 12, 2026)

Approved by Jonna (To Rock Solid). `tests/checks.js` runs axe-core (WCAG 2 A and AA) on every view of the portal
and fails on any labels, contrast, names, roles or keyboard problem. First run found three, now fixed: muted text
(`--ink-3`) darkened to `#4f6f87`, closed drawers are `visibility:hidden` (they were focusable off-screen), and the
practice banner line is no longer faded. Needs `npm install` in `tests/` (axe-core).

## Storage watch, date-proof checks and job keys (CN-278, December 6, 2026)

Approved by Jonna (recommendations 2, 6 and 7 of the Dec 6 analysis):

- **Job keys.** Already in place: Checks and Publish and sponsorship-data's Member 360 Feed read and write only their
  own repository and use GitHub's own key. The Website Sponsor Signal keeps `WEBSITE_DISPATCH_TOKEN` (it starts a job
  in GitMISMO.github.io), and the hourly robot lives in GitMISMO.github.io and saves into sponsorship-data, so it keeps
  `SPONSOR_DATA_TOKEN`.
- **Storage watch.** Any data file over 70% of the relay's 1 MB (716,800 bytes, `HL_STORE_MAX`) is a red Storage
  Problem on System Health naming the file and its size, so it goes into `data/health-report.json` for the Failure
  Watcher. It measures the files in `HL_FILES` plus this month's `log-YYYY-MM` and `mailtext-YYYY-MM`, every 6 hours,
  for admins and the robot. `tests/health.js` (the 8 am robot run) lists every file in the data folder (invoice PDFs and
  logos included) and fails the run on one over the limit. The activity log and the email text were already one file
  per month; `log.json` keeps only the latest 300 entries and mailin trims after 60 days.
- **Date-proof checks.** `CHECK_CLOCK=2026-12-31T15:00:00 node checks.js ...` runs every check with the clock moved
  to that moment, in the checks and in every page they open (each page's `Date` is moved by the same amount; timers
  run as usual). Run it at a month-end and at Dec 31 after a change that touches dates. `tests/feed-check.js` has its own
  fixed clock.

## The page safety list, and publishing only after the checks pass (CN-229, December 6, 2026)

Approved by Jonna (To Rock Solid items spon-csp and spon-gate):

- **Page safety list.** `index.html` has a Content-Security-Policy at the top of `<head>`: the page may load code only
  from resources.mismo.org (and its own inline scripts), and may send or read data only from resources.mismo.org, the
  save relay and the prospectus's Availability flow (Power Automate). Fonts come from Google Fonts. An injected script
  can't load code from anywhere else or send records anywhere else. If a change starts using a new place, add it to
  the list in the same change. The check "the page safety list ... (CN-229)" in `tests/checks.js` fails if the list is
  missing, comes after a script, lets the page reach anywhere, or blocks anything the portal does in practice.
- **Publish only after the checks pass.** Checks and Publish packages and publishes the page only after every check
  passed. GitHub Pages' source is GitHub Actions, so a push to main runs Checks and Publish and the page goes live
  only when every check passed. If one fails, nothing is published
  and resources.mismo.org/sponsorship/ stays as it was until a change passes. To publish again without a change, run
  Checks and Publish from the Actions tab (Run workflow). A commit marked `[skip ci]` runs no checks, so it is not
  published until the next change; use it only for notes (README, CHANGELOG).

## Background problems go on System Health, not on screen (CN-120, November 30, 2026)

Approved by Jonna: no pop-ups, banners or toasts to staff about problems in the background. They now show only on
System Health, as a Problem or Warning line with what's wrong, since when, and what fixes it (`fix` on each row in
`hlCheck`). System Health, its menu button and its red count are Jonna's only (`hlIsJonna`: the admin role and
jcritchley@mismo.org; the practice user stands in for her in `?practice`). Moved:

| Was on screen | Now |
| --- | --- |
| The red "saved records weren't found" banner (`missingFile`) | Saved Records, a Problem line (since when the file was missed) |
| "GitHub's hourly limit was reached, so the portal is pausing its refreshes" (`#rl-line`) | GitHub's Hourly Limit, a Warning line |
| The Sponsorship Requests list check's "couldn't be checked" and "doesn't match" notes on Inventory | The Sponsorship Requests List line, with the records sent again, the extra slots and Send Again Now (`listSyncDetail`) |
| The amber "Payments updated" date in the left panel when MISMO Money's file was over 3 days old | MISMO Money Payments (already a line) |

Kept, worded calmly and naming no system: a save that waits out the limit ("Your change is kept here and will save
shortly, by itself"; only for the person's own save, `RL.saving`), a save that didn't go through ("was not saved
(it didn't go through) ... please make the change again"), "Some records didn't load. Reload the page" when the
page just opened didn't load (`loadFailed`), read only, and offline/sign-in. Work to do (held spam applications,
MISMO Money payments that match no record, emails that need a company) and the reload-for-a-new-version bar are
not problems and stay.

## The masthead (CN-053, November 26, 2026)

The masthead is Certification Management's (resources.mismo.org/cms/) to the pixel, so the MISMO logo sits in the
same spot in every internal tool: a 68px navy bar (13px above and below the logo box, 22px in from the left, a 1px
line along its foot), a white logo box (9px 13px padding, 5px corners, a 1px sky line under it) with the logo 24px
tall, 14px gaps, a 1px divider as tall as the box, and the name at 16px, weight 500, #94c8e9. Under 560px it uses
Certification Management's phone numbers (a 62px bar, the logo 19px tall). The rules are the `/* ---- masthead ---- */`
section of `index.html`; it wins over the older masthead rules above it by source order. The left menu, its phone
overlay and the version bar hang below the bar by its measured height (`--mast-h`), so they follow it. `tests/checks.js`
compares every number with Certification Management's at 1400px and 390px wide; change both together.

## The December hat (CN-052, November 26, 2026)

From December 1 to 31 the shared `/assets/holiday.js` (owned by Forms and shared pages) puts a santa hat on the O of
the masthead logo, with a little snow the first time the portal opens in a session. `session.js` loads it by itself on
this page (it has the sign-in chip, `#rs-account`) for MISMO and MBA sign-ins, and it finds the logo by itself
(`.mast` `use[href="#mismo-logo"]`, on `.plate`), so `index.html` has no hat code of its own. The older top-left hat
(`.santa`, `#mismo-hat`, `html[data-season="december"]`) was removed: holiday.js sets `data-season="december"`, and
that hat's masthead padding moved the logo and sign-in chip down 10 pixels. Never add December CSS here. Preview
any time with `?holiday=preview`. `tests/checks.js` serves the live holiday.js and checks that the hat sits on the O
and the masthead doesn't move.

## The browser's Back button (CN-033, November 25, 2026)

`index.html` loads the shared `/assets/back.js` (owned by Forms and shared pages, GitMISMO.github.io) right after
`session.js`. Each left-menu button carries `data-hq` (the same name as its `data-view`), and `showView` puts
`aria-current="page"` on the page showing, so each page picked is a Back step. Back closes an open panel first; the
panels are registered with `MismoBack.layer` next to `closeDocked`, bottom first: the stage list, the company card,
the application, workgroup/other and prospect panels, the two imports and the Read the Whole Email box, each with the
close its own X uses. Never copy back.js here or add `history.pushState`. `tests/checks.js` serves `/assets/back.js`
from the live copy and checks it (Back returns to the last page and closes a record first; Forward; X then Back).

## The price list

`Sponsorship-Prospectus/catalog.json` is the one place tiers, prices, registrations, slot counts
and days are set. The portal reads it when it opens and uses it for Inventory and for the price
check: every application from a prospectus is charged the price list's price, whatever the page
sent, and anything that doesn't fit (a wrong price, an opportunity sold at the wrong tier) is
flagged on the record until it is approved.

To change a price or a slot count: edit `catalog.json`, run `node tests/apply-catalog.js` to carry
it onto the prospectus template, the pages and the portal, run `python3 tools/build.py` in the
Sponsorship-Prospectus repo, run the checks, and publish every changed file.

New prospectuses are made from one template; see the Sponsorship-Prospectus README.
The checks fail if any page disagrees with the price list.

## The Sponsorship Requests list

The portal is the one true record; the SharePoint list is a copy the Team Emails flow keeps so
the prospectuses can count sold slots. Every time the portal opens (the robot opens it hourly) it
reads the list through the Availability flow and compares it with the records. A record the list
has wrong or missing is sent to it again (at most once a day each), and a sold slot the list holds
that no record accounts for is shown on Inventory to be cleared in SharePoint.

## The list Member 360 reads (CN-016, November 23, 2026)

Approved by Jonna (Nov 24, 2026 notice): Member 360 shows each company's sponsorship activity in a Sponsorship section
on its record. It reads `data/feed-member360.json` in sponsorship-data through the save relay
(`/sponsorship/data/feed-member360`) with its own users' sign-in, matches by Aptify Company ID (the company name when
there is none) and never writes here. Shape (add fields, never rename or remove):
`{updated, count, companies:[{cid, name, prospect:{stage, owner, lastTouch, nextStep, open, nextDate, kind, season,
interestedIn, leadNo, createdDate}, sponsorships:[{event, package, amount, status, invoiceSent, paid, kind, no,
invoiceNumber, amountPaid, ...}], lastEvent:{date, what}, key, aka}]}`. Every company the portal knows
(`companies()`: prospects, applications, workgroup and other sponsorships, touchpoints), one per `companyKey`. `cid`
comes from a record's `aptifyCustomerId`, else MISMO Money's paid order for its invoice number, else blank.
`prospect.stage` is the newest open prospect's stage (blank when none); owner and last touch follow `coFill`.

`tools/member360-feed.js` builds it from the data files with the portal's own rules (its copied constants are compared
with `index.html` by `tests/feed-check.js`, so change both together). The sponsorship-data workflow **Member 360 Feed**
(`.github/workflows/member360-feed.yml`) runs it on every push that changes the records, every morning (10:23 UTC) and
by hand, with that repository's own `GITHUB_TOKEN`; it rewrites the file only when a company changed or the copy is
over 20 hours old. System Health shows it as Member 360 Sponsorship List (late after a day and a half, red after 3).

CN-376 (approved by Jonna Dec 7, 2026): the same workflow keeps an exact copy at
`data/member-360/feed-member360.json` in sponsorship-data, rewritten whenever the list changes (and on any push that
touches either file). That folder holds nothing else; Member 360's read-only relay key for it lets people with Member 360
but not the portal see the Sponsorship section.

## Sponsors and Prospects, the Member 360 way (November 19, 2026)

Jonna: "make it similar" to Member 360, in how it works. **Home** opens first. **Sponsors and Prospects**
(`view-spm`, `renderSpm`) follows Member 360's Members and Prospects: tiles by relationship (`LIFE`), a band
(current sponsors by top tier, **Outstanding** by summit and kind via `coOwed`, summit first, and the sponsor
pipeline), New Prospects This Week, the relationship tabs, summit/kind (`spmWhatMatch`), stage and owner filters,
Outstanding Only, the A to Z bar and 50 rows at a time; choices are kept in `sponsorship:spm`. The company
record's Overview follows Member 360's: stage bar per deal, Money / Benefits Used / Open Deal, Key Contacts,
Recent Activity, Company Details; its band reads Tier, Sponsor Since, Sponsorship Ends, this season, Last Touch.
The summit-first page (`view-spx`) stays in the page, unlinked.

## The logo as a file (November 20, 2026)

Download Logo works without a SharePoint sign-in. The online prospectus sends the logo (`logoBase64`) and its file
name (`logoFileName`, `<reference> - <company>.<ext>`). The Sponsorship Intake flow saves it to Sponsor Logos on
the MISMO Summits site as before and, in its last step (**Save Logo**, after the sponsor's confirmation email, run
even if that email fails), also PUTs it to the relay as `data/logo-<reference in lower case>.json`
(`{reference, name, type, data, at}`). `fromProspectus` keeps the file name on the record as `logoFile`; older records
find it on their request in `data/inbox.json` (`logoFileOf`).

`logoOf(apps, companyKey)` picks, in order: a logo added on the company card (`data/logo-co-<key>.json`, noted on
`companies/<key>.logo`), the newest application's `data/logo-<reference>.json`, then the website's logo from the
sponsor feed. The file is read once on click (`db.once`, never polled) and handed over as a download with its own
name; if the relay has no copy (a request from before November 20, or a logo too big for the relay's 6 MB limit), it
falls back to SharePoint's `_layouts/15/download.aspx` link. **+ Add a Logo** / **Replace Logo** on the company card
saves a file of up to 4 MB with `db.putOnce`. Download Logo is on the company card and under Company Details, and
Download the Logo is on the application.

## Payment follow-ups for workgroup and other sponsorships (November 21-22, 2026)

Jonna asked for automatic past-due follow-ups for workgroup sponsorships (Nov 21), then that they start only "when amy or
we trigger the automated follow up button", as a friendly nudge with the invoice attached, for the AI Webinar sponsorships
too (Nov 22). On a workgroup or other record that is Pending Payment, the **Payment Follow-Ups** section (`chaseSection`)
takes the invoice PDF (stored as `data/invoice-<record id>.json`, {name, type, data, at, by, recordNo}, up to 2 MB; the
record keeps `invoiceFile`) and has **Start Automated Follow-Ups** (needs the invoice date, the PDF, and
`billingContactEmail` or `contactEmail`). Start sets `chaseOn`, `chaseBy`, `chaseAt`; Stop sets `chaseOn:false`,
`chaseStoppedBy`, `chaseStoppedAt`. `wgChaseRun` (after the records load, every 30 minutes, each robot run, and right
after Start) queues an outbox email for each record that is on and due: the first at once, then every `CHASE_BDAYS` (10)
business days after `lastFollowUpDate`, until Paid; weekdays 8 am to 6 pm Eastern only (`wgChaseHours`). Kind
`wg-pastdue` (workgroup) or `os-reminder` (other); id `bpd-<record id>-<n>`; To the billing contact (else the sponsor
contact); Cc the sponsor contact, `BILL_CC` (Jonna, Amy, Kelly); MBA is not
copied (Nov 22, 2026); `attachments: [{Name, ContentBytes}]` with the invoice. The Team Emails flow's Default case sends To, Cc,
Subject, bodyHtml and Attachments; a request with `fromBox` (the payment reminders, since Nov 25, 2026) goes from that shared mailbox, mismosponsor@mismo.org, so replies are logged on the company, and any other from Jonna's mailbox. When it runs (Nov 30, 2026, after Bernie got one invoice request three times): GitHub's push webhook on sponsorship-data starts it, but its trigger condition only lets a push through when it touches `data/outbox.json` or `data/applications.json`, and runs go one at a time (concurrency 1). A run that sent anything waits a minute after writing `outbox-sent` (Wait Before the Next Run), because for a few seconds after a save GitHub can still hand back the old file; without the wait the next run read the old list and sent the same email again. Once `outbox-sent` lists it, `chaseTrim` takes the invoice bytes
off the outbox entry. The record keeps `followUpCount`, `lastFollowUpDate`, `followUps`; the history says "payment
reminder n emailed automatically ... invoice attached". Billing Contact Name and Email are on every workgroup and other
record. System Health has a Payment Follow-Ups row.

## Activity, System Health, Forwarded Emails (November 21, 2026)

Asked for by Jonna ("create an activity tab like member 360 and a system health tab ... to make this a rock solid program").

- **Activity** (`view-activity`, `renderActivity`, under Records): rows from the activity log (`log/main` plus the monthly
  `log-YYYY-MM` files, read with `db.readLog` for the period picked), touchpoints (not the ones made from mismosponsor@
  emails), `mailin` (each forwarded email, with its status) and `plans`. Entries by the portal itself, the robot, the
  online prospectus, the Registration Desk and the like (`ACT_AUTO`) are left out. Four boxes (Changes Saved,
  Touchpoints, Forwarded Emails, People Active), the band (Last 14 Days, Who Did What, Kind of Work) and the filters
  (search, Who, What, When) work as Member 360's; a company name opens its card.
- **System Health** (`view-health`, `hlCheck`, `hlPaint`; the menu button `#tab-health` shows for Jonna only since
  CN-120 (`hlIsJonna`), with a red count in `#pip-health`). Rows: MISMO Money Payments (late after 2 days, red after 4), Prospectus
  Applications (`inbox`), Applications Taken In (inbox references with no record and not in `inbox-taken`), the
  mismosponsor@ mailbox, Forwarded Emails Without a Company, the Registration Desk, the Summit HQ agenda and MISMO Media
  (read through the relay with the viewer's sign-in; "Your sign-in can't read it" is not a fault), the price list, the
  Sponsorship Requests list check (`listSync`), the Team Emails flow (anything queued over 20 minutes and not in
  `outbox-sent`), failed emails in 7 days, failed saves in 7 days, storage (biggest data file against the relay's 1 MB
  limit, admin only, every 6 hours), the hourly robot (`robotAt`) and **Rule Checks** (`hlRuleChecks`: made-up examples
  through `companyKey`, `sharesOf`, `leadStage`, `coTypeOf`, `prospectusRef`, `appLive`, and data checks for duplicate
  application, prospect and prospectus numbers, applications with no company and prospects for an unknown summit).
- Every open copy checks 45 seconds after opening and every 30 minutes; the result is kept in `data/health.json` as
  `health/main` (at most every 30 minutes unless a Problem or Warning changes; the robot's runs set `robotAt`). `saveFailed`
  also keeps each failed save as `health/e…` (the same message once an hour per browser). Nothing is emailed from it.
- **Relay Page Errors, Last 24 Hours** (CN-619, built Dec 27, 2026): `hlRelayErrors` reads sponsorship-data
  `health/errors.json` (the save relay writes it for the prospectuses once the project has `"pageErrors": true` in the
  relay's projects.json) through `/sponsorship/file/health/errors.json`; no file means none. Signed-in users can read it
  only once the project also has `"readable": ["health/"]`; until then `tests/background.js` answers it from GitHub for
  the robot, and other open copies keep what the last check found.
- **Failure Watcher report** (CN-180, approved by Jonna Dec 5, 2026): each time `health/main` is saved, `hlReport` also
  rewrites `data/health-report.json` in the hub's format (`{ system: "Sponsorship Portal", checkedAt, problems: [{ key,
  name, level, note, details, since }] }`): every Problem (`red`) and Warning (`amber`) on System Health, nothing that is
  fine. `key` is the row's key; `since` is kept in `health/main` (`since`) so it stays the same from check to check;
  the note leaves out hour counts and clock times (`repNote`) so it only changes when the problem does, and the full
  note, what the row checks and What fixes it go in `details`. The hourly robot (`tests/background.js`) runs the check
  before it closes, so the report is fresh every hour, 7 am to 7 pm ET. The Failure Watcher in mismo-connections
  decides what reaches Jonna; the portal sends her no health emails and opens no issues. The GitHub health check
  (`tests/health.js`, 8 am ET) still just fails when something has stopped, and the watcher finds the failed run.
- **Version notice**: the page fingerprints itself (`verRead`) and checks every 15 minutes; when a newer one is
  published, `#ver-bar` asks to reload. The version shows under Checks on System Health.
- **Numbers never given twice**: `nextAppNo` and `nextLeadNo` remember the highest number this page has handed out
  (`givenNo`). The rule check found two prospects with the same number in practice when a re-read arrived between two
  new prospects.
- **Forwarded Emails tile** on Home (`.hm-fwd`, `data-hmfwd`), as Member 360's: the count of emails to mismosponsor@
  that still need a company, the newest two, and what else is waiting; selecting it opens the Outreach Planner's Also
  Waiting on the mismosponsor@ list. When everything matched it says so and there is nothing to do.
- Outreach Planner: the week is rows (`.op-week .op-day` is a grid: the day on the left, the cards across), and Who to
  Touch is a closed `<details>` (`#op-whosect`) with its count. Menu pages open at the top.

## Sponsors, Prospects, Also Waiting, MISMO Media (November 21, 2026)

- **Sponsors** (`view-spm`, nav label Sponsors) lists only companies that sponsor now, applied or sponsored before
  (`SPM_LIFE`); its band's third column is Sponsors by Summit (`data-spmpick` sets the summit filter); New Sponsors
  only (no prospects). Prospects live on **Prospects** (`view-plist`).
- **Pipeline**: `#flow-types` (Summit / Workgroup / Other) sits above the band in `.flowkinds`, with `#flow-kindnote`.
- **Also Waiting** (`#op-also`): number boxes (`data-awt`: apps, late, inv, mail, newp) and one pane at a time
  (`.aw-pane`, `opState.aw`); the mismosponsor@ box (`#flow-mailbox`) and New Prospects (`#flow-newbox`) are panes.
- **MISMO Media**: `loadMediaFeed` reads `/marketing-hq/data/feed-sponsor-benefits` (read only, every 15 minutes while the tab shows; CN-117);
  `mediaDone(a, summit, "linkedin"|"micdup")` makes those two benefits show done. Shape in the Connections Map:
  `{updatedAt, entries:{<id>:{appNo, company, summit, benefit, status, on, url, by, at}}}`; matched on appNo, else
  company name; no summit = every summit; draft/planned/cancelled ignored. Nothing is written to the records.

## Back to kinds, one company card (November 21, 2026)

Nav: Home, Outreach Planner, Pipeline, Prospects (`view-plist`), Sponsors and Prospects (`view-spm`), Benefits;
Sponsorships: Summit (`view-pipeline`), Workgroup, Other; Records: Inventory, Money, Prospectuses.

- **Pipeline** (`renderFlow`): `flowState.type` is `summit` (default), `workgroup` or `other` (`FLOW_KINDS`,
  `flowKindOk` with `coTypeOf`); the whole page (headline, funnel, drill lists, rows) is that kind only.
- **One company card**: `openDrawer`, `openBill` and `openLeadDrawer` are wrapped so a record with a company opens
  docked inside `#co-panel` (`dockRec`: the drawer element moves into `#cp-dock`, class `docked`, the card body hides,
  `#cp-dockback` says Back to the company). Closing the record (Back, Cancel, ×, Escape) undocks it and shows the card
  again (`undockEl`); closing the company closes a docked record first. A new record with no company opens on its own.
- **New Sponsors / New Prospects** (`paintNewIn`, `newInRows`, `npRange` on the Sponsors and Prospects page): a
  sponsor is new on its application's `approvedDate` (else `dateSubmitted`) for Approved/Pending Payment/Paid/In
  Kind/Written Off, or a workgroup/other sponsorship's `periodStart`/`invoiceDate`; a prospect on `createdDate`.
  Periods: this month, last month, this year, any of the last 24 months, or custom dates; kinds via `coTypeOf`.
  State in `sponsorship:spm` (`np`).
- **Prospects**: Summit / Workgroup / Other buttons (`coTypeOf`), `#pl-summit` (a Series counts for its year's
  summits; "Summit Not Picked Yet"), and a Which Summit picker in each summit row (`data-leadsummit`).
- **Outreach Planner**: Past Due is a strip (`.op-catch`) above `.op-week` (five columns, each only as tall as its
  cards); empty Who to Touch cards are left out.
- Home no longer has Team Activity; `.wrap` bottom padding is 24px.

## When a save fails (November 20, 2026)

Amy approved Guidehouse: the screen said Approved, the invoice request went to Bernie and the list was
updated, but the save to `applications.json` never landed (it failed silently), and a save moments later made
from the screen's unsaved copy wrote only `updatedAt`, so nothing looked wrong. Now `saveApp`, `saveLead` and
`saveBill` call `saveFailed()` on any failure: a **Not Saved** message, the panel says Not saved, and the file is
read again (`db.reload`) so the screen shows what is saved; the promise rejects. `doSave` queues its emails
(`doSaveAlerts`), writes its history line and shows "Saved" only after the save resolves; the list update in the
`saveApp` wrapper and the Payment Made emails from MISMO Money and the Registration Desk wait the same way. A 409
now retries up to seven times with a short random wait. Practice: `__practice.failNext(file, n)` makes the next n
saves of a file fail.

## Just Came In (November 20, 2026)

Home's hero starts with **Just Came In** (`.hm-in`, built in `renderHome`): every application still Submitted
(first), then every application that came in through a prospectus (`prospectusRef`) this calendar month, whatever its
status now (not Declined), newest first; no prospects (Jonna, November 21, 2026). Up to eight cards (two on a phone),
each opening the record itself (`data-fkind`/`data-fid`/`data-direct`). The headline sentence also counts the
applications to review.

## Outreach Planner (November 19, 2026)

To Do now looks and works like Member 360's Outreach Planner (`view-todo`, `renderTodo`, nav label Outreach Planner).
Items come from `opItems()`: open prospects' `nextFollowUpDate` (kind `lead`), a prospect follow-up marked done
(`lastFollowUp` on the lead, kind `leaddone`, so it shows as done and can be reopened), touchpoint next steps no open
prospect carries (`touches[].next`, kind `touch`), and planned touches in **`data/plans.json`** (kind `plan`:
`{co, coName, day, owner, lane, by, at, done, doneBy}`). The page: the navy headline (`#op-top`, where to start and
five number boxes), Everyone / one person and This Week / Next Week / Past Due chips (`sponsorship:planner`), Up Next
(Email, Log a Touchpoint, Move to…, Mark Done, Show the next one), the week board (Past Due plus Monday to Friday;
weekend dates sit on Friday), Communicated This Week, Who to Touch (`OP_LANES` / `opLanes`: prospects with no next
date, prospects gone quiet 30+ days, current sponsors not in for the next summit, benefits due in 30 days, sponsors
gone quiet 60+ days, past sponsors to win back; anyone touched in the last 7 days or with an open item through next
week is left out), Also Waiting (applications to review, payments past due, waiting on an invoice, the mismosponsor@
emails, New Prospects) and All Follow-Ups. Dragging a card (`dragstart`/`drop` on `.op-day[data-opday]`) moves a plan's
day, a touchpoint's `next.due` or a prospect's `nextFollowUpDate`; `opMove`, `opDone`, `opAddPlan` and `opDropPlan`
each push onto the Undo stack.

## To Do and Sponsors & Prospects (November 19, 2026)

From Amy's feedback ("easy to see who is a sponsor for what and who is a prospect for what", summit first, and
what needs to be done as the first thing seen). **To Do** (`view-todo`, `renderTodo`) is the default view: follow-ups
due (open prospects' `nextFollowUpDate` and `touchFollowUps`), applications to review, payments past due, coming up
this week, prospects with no follow-up date, waiting on an invoice, and the moved mismosponsor@ and New Prospects
boxes; My Work / Everyone is kept in `sponsorship:todo`. **Sponsors & Prospects** (`view-spx`, `renderSpx`): one
button per upcoming summit (`spxUpcoming`), Workgroups and each other type; sponsors are applications whose
`sharesOf` include that summit (or active workgroup/other records), prospects are open leads of that kind; a summit
lead carries `summit` (a summit key or "<year> Series"), and leads without one are listed under each summit of their
season with a picker (`data-leadsummit`). The old Home is **At a Glance** and the Pipeline sit under Records; the
Sponsors and Prospects list views (`companies`, `plist`) stay in the page, unlinked.

## Companies (November 18, 2026)

It's about the company, not the sponsorship, the way Member 360 works. A company is every record
with the same `companyKey` (prospects, summit applications, workgroup and other sponsorships, and the
emails and notes in `data/touchpoints.json`), put together each time by `companies()`; nothing is
stored twice. The only company-level data is `data/companies.json` (`companies/<key>.owner`).
**Home** (the first tab) is the day and the season at a glance; **Sponsors** lists every sponsoring,
applied or past-sponsor company once (`SPONSOR_RELS`); **Prospects** (`view-plist`, `renderProspectList`,
since Nov 19, 2026 at Amy's request) lists every prospect, one row each, with type buttons, My Prospects /
Everyone and Open / Hold / Lost kept in this browser (`sponsorship:plist`); the
**company record** (`openCompany`) has its band, journey, open opportunities with a stage bar, all its
sponsorships, one Activity timeline, contacts and money. Pipeline rows open the company; a company's
own buttons open the record itself (`data-direct`). Every number in the Pipeline headline and each stage box has `data-fdrill` (open, worth, due, late, new, newweek, duenow, `stage:<name>`); selecting one fills `#flow-drill` under the headline from `drillOf()`. Log a Touchpoint saves to `touchpoints.json` with
`type` (Call, Email, Meeting, Event Conversation, Note, Other), `about` (`summit`, `workgroup`, an
Other Sponsorship type key, or empty for General), `contact`, `summary`, and an optional
`next: {text, due, onLead, done, doneBy}`. When the company has an open prospect of that kind, its
Next Step, follow-up date and last contact date are set on the prospect too (`onLead`), so the
follow-up isn't counted twice; otherwise the touchpoint's own follow-up shows on Home, under Due Now
on the Pipeline and in the company's Follow-Ups until marked Done. Emails get the same About picker. The look follows Member 360's (navy gradient tiles, squared tags).

## Prospects on the Pipeline (November 24, 2026)

Amy: "it's about where the prospects are in the pipeline". The Prospects menu item is gone (showView("plist") opens the Pipeline with flowState.group = "prospects"); view-plist stays in the page, unlinked. Under the Pipeline's stage boxes: #flow-band (paintFlowBand: Forecast, Prospects by Summit/Workgroup/Type, Follow-Ups from flowFuOf: late, week, later, none), then New Prospects (#pl-newp, paintNewBox("pr"), starting on the kind picked). The list adds #flow-what (flowWhatChoices / flowWhatOk: a summit key or summit:-, wg:<name> or wg:-, type:<key>), flowState.fu, and #flow-mine (owner = whoAmI()). A summit prospect's What says its summit, or that none is picked yet.

## The Pipeline (November 18, 2026)

One list of every sponsorship, from first contact to paid, the way Member 360 works its prospects:
summit sponsorships, workgroup sponsorships and every Other Sponsorship type, prospects included.
Nothing is stored twice; each row is read from the record it lives in and shown on one scale
(`PIPE_STAGES`): Lead, Contacted, Meeting Scheduled, Proposal, Verbal Commitment (a prospect's
stages, in `leads.json`), then Application In, Approved, Pending Payment and Paid (the summit
application, workgroup or other sponsorship's own status, through `APP_TO_PIPE` and `BILL_TO_PIPE`),
plus Hold and Lost. Older prospect stage names are read as the new ones (`LEAD_LEGACY`).

A prospect has a type (`stype`: summit, workgroup or an Other type key), and a workgroup prospect
names its group. **Start the Sponsorship** on a workgroup or other prospect opens the new record
filled in (`fromLead`); saving it marks the prospect Converted to Sponsorship (`linkedBillNo`).
The old Prospects tab is folded into the Pipeline (its view and code are still there, with no tab).
So are Summit Sponsorships (`view-pipeline`, the summit board), Workgroups (`view-workgroup`) and
Other Sponsorships (`view-other`), since November 18, 2026: no tabs, views and code kept so the
record panels work as before. In their place on the Pipeline: the type buttons, **All**
(`pipeItems(true)`: every record however old, archived included), **New Sponsorship…**
(`#flow-newkind`: summit application, workgroup, any other type, or a new type into `#otype-form`),
and **waiting on a next step** (`todo`: an application's first `tasksFor` task, or a draft
workgroup or other sponsorship), which joins Due Now and the Pipeline's menu count.

## Other Sponsorships and types

Any sponsorship that isn't a summit or a workgroup is an Other Sponsorship (`data/others.json`),
with its type on each record (`otype`). Types are `OTHER_TYPES_BASE` (the AI Webinar Series, split
50/50 with MBA) plus the ones added with **New Sponsorship… → A New Sponsorship Type** on the Pipeline, kept in `data/settings.json`
(`settings/main.otherTypes`): name, what each one is called, MISMO's share, and the partner if
the money is shared. MBA is no longer sent a past-due notice; MISMO follows up with the sponsor itself
(Payment Follow-Ups, Nov 22, 2026). The AI webinar records were copied into `others.json` under the
same ids and numbers the first time an editor opened the portal; `data/webinars.json` is kept as it
was.

**Goal vs. Pipeline** (November 28, 2026): the Pipeline's Summit view shows, for each summit still to come,
MISMO Money's forecast against secured (paid, invoiced, approved, from `summitRoll`), applications in, and open
prospects' Prospect Value (`forecast` on a prospect; a Series prospect split three ways; no summit picked: not
counted). MISMO Money writes the forecast to sponsorship-data `data/mismo-money-forecast.json`, read only here:
`{"for":"sponsorship", "fy":2027, "madeAt":ISO, "line":"Sponsorships: Events", "summits":{"Winter 2027":147416.66, ...}}`
(a summit's value may also be `{"forecast":n}`). Until it exists the band shows the pipeline without a goal and
System Health's MISMO Money Forecast row says it isn't shared yet.

**Publish on MyMISMO** (November 27, 2026): the box on each Prospectuses card is kept in
`settings/main.mymismo` as `{pages:{"series-winter":true,"spring":false,"fall":false,"spring-fall":false},
changed:{<key>:{by, at}}}` (until a box is first saved, Series + Winter is on and the rest are off).
The website's sponsors job copies `pages` (and nothing else) to the public
`/sponsors/prospectus-app.json`; the MyMISMO app's prospectus (`Sponsorship-Prospectus/app/`) offers
the programs that are on.

## The mismosponsor@ mailbox

Web logos only (November 30, 2026): + Add a Logo takes PNG, JPG, WebP or SVG (`WEB_LOGO`) and refuses anything else, the mailbox keeps only those image types (`MAIL_LOGO`), and the prospectuses and the app take only those four. A company or record whose logo is still an EPS, AI or PDF shows `logoWarn()` (the website's feed skips those files). Logos (November 24, 2026): the flow (includeAttachments on) keeps each image attachment whose name says logo, or any non-inline image when the subject says logo, up to 3 MB (Filter logos), PUTs it to data/maillogo-<received yyMMddHHmmss>-<base64 length>.json as {name, type, data, from}, and lists them on the email as logos:[{name, type, store}]. mailLogo() saves the first (one named logo, if any) as the matched company's data/logo-co-<key>.json and companies/<key>.logo (via: "mismosponsor"), the same as + Add a Logo; the Summit Sponsor Feed copies it to the website within a few minutes (CN-022 signal). The email gets logoSaved.

Signature pictures aren't logos (December 4, 2026): an emailed image Outlook named itself (`Outlook-…`, `image001.png`, or a name with a line break) is a picture in someone's signature, so `mailSigPic` leaves it out and it never becomes the company's logo. Only a file someone attached does.

Declined asks first (December 5, 2026): `askStatus` opens a box under the status buttons for Declined (summit sponsorships) and Cancelled (workgroup and other sponsorships). It says what the change does and whether Bernie already has the invoice request, and its Decline It / Cancel It button stays off until a reason is typed; the reason is added to the status notes as "Declined <date> by <name>: <reason>". Keep It sits on the left, so a repeat click on the status buttons never declines.

Missed queue items are nudged (December 5, 2026): `nudgeQueued` runs whenever the outbox is read (anyone with the portal open, and the hourly robot). An item still `queued` and not in outbox-sent 3 minutes after `queuedAt` gets `nudgedAt` and `nudges` set, which commits the outbox and starts the Team Emails flow again. outbox-sent is reloaded first; at most one nudge per item every 5 minutes, 6 in all. Written Off goes through `askStatus` too, `armDangerButton` ignores a second click within 0.7 seconds (a double click), switching to In Kind with money on the record is armed, and leaving Paid on a workgroup or other sponsorship is armed.

An email passed along inside MISMO is matched on the quoted sender (December 11, 2026, Jonna: Amy's forward of Kelly's forward of Larry Tran's MGIC request waited for a company). `mailParse` takes the first forwarded header, which here was Kelly's, so the email had no outside address of its own. When `mailDecide` finds no outside address in the header, it now looks at the addresses in the quoted text: an address or domain that belongs to exactly one known company decides it; several go to the pick list; nothing new is made from a quoted address. Practice email m-t-4 checks it. The MGIC email was logged on MGIC by hand the same day.

Payment Made goes once per sponsorship (December 9, 2026, Jonna: FICO's went out again at 3:39 PM). Amy's tab had been in the background since before the morning's payment; it came back with its old copy, where AN00050 was not yet Paid, and `autoApplyMoney` marked it Paid again and queued a second Payment Made (the one-hour look-back in the local queue saw nothing). Now `autoApplyMoney` re-reads applications, workgroups, others and the outbox before saving and works the plan out again from that read (`moneyApplyNow`), and `queueAlert` for `paid` (`ONCE_KINDS`) re-reads the outbox and queues nothing if any Payment Made (not cancelled) already exists for that record, at any age. Pressing Payment Made on a record still sends (`__resend`).

A failed "sent" record is tried again (December 9, 2026, Jonna: FICO's Payment Made email went out three times). The portal queued it once (AN00050, Dec 9, 12:01 UTC, from MISMO Money); the hourly robot's saves started three Team Emails runs in the same seconds, and each sent it and then got 409 CONFLICT writing `outbox-sent` (Record Sent), so none recorded it and the next run sent it again (the 13:01 nudge sent it a last time and recorded it). Jonna saved the flow change Dec 9, 2026: after Record Sent, **Retry Record Sent** (Do until `statusCode` is 200, 10 tries, 5 minutes; runs only when Record Sent failed or timed out) re-reads the list (Get Sent Again), writes it with the ids sent (Record Sent Again) and waits 10 seconds after a failed try (Pause Before Trying Again); Wait Before the Next Run runs after it succeeds or is skipped. Record Announced (`hq-announced`) now runs only inside **Any New Sponsors** (length of New Sponsors > 0), so it no longer writes, or hits a conflict, when nothing is new.

Invoice attachments go as a file (December 8, 2026, Jonna: Cotality said the PDF wouldn't open). The Team Emails flow's send steps pass `attachments` straight to Outlook, which takes `ContentBytes` as file contents: given the plain base64 text, it attached that text as the ".pdf", so the Nov 24 reminders (ServisBOT, Black Lake) and Dec 7 (Cotality) carried files no reader opens. The reminders now send `ContentBytes: {"$content-type": "application/pdf", "$content": <base64>}`, which Power Automate reads as the file itself. Tested with one reminder sent only to Jonna (the PDF opened). No flow change.

Sponsor emails wear MISMO's email look (December 7, 2026, Jonna: Cotality's payment reminder went out as plain text while the team emails are branded). The team emails (New Sponsorship Request, the invoice request to Bernie, New Summit Sponsor) are built in the Team Emails flow; the emails to sponsors go through its Default case, which sends `bodyHtml` exactly as the portal wrote it. `brandEmail({title, subtitle, text, rows})` now wraps the payment reminders (`wg-pastdue`, `os-reminder`: "Payment Reminder", or "Payment Reminder n") and the invoice email sent from a record ("Your MISMO Sponsorship Invoice") in the same look as the team emails: the navy band with the MISMO logo (resources.mismo.org/member-360/mismo-logo-email.png), the sky rule, a title, the text as written, an Invoice table from `brandRows` (sponsor, sponsorship, period, invoice, invoice date, amount due; empty ones left out) and a navy footer pointing to mismosponsor@mismo.org. The words are unchanged and `bodyText` keeps the plain text. No flow change.

Each sponsorship is announced to Summit HQ once (December 5, 2026, after Rosalyn got "New Summit Sponsor: Sagent" twice): the Team Emails flow's New Sponsors step used to treat any approved or paid record missing from Summit HQ's copy (`portal-applications`) as new, so Sagent going Approved, then Declined, then back to Approved announced it twice. `data/hq-announced.json` (`{list: [appNo, ...]}`, written only by the flow; seeded with the 45 sponsorships already booked or ever approved) lists every sponsorship already announced. The flow reads it (Get Announced, after Get HQ Copy), New Sponsors leaves out any appNo already on it, and after Each New Sponsor, Record Announced writes the list back with the new ones added (the list may hold whole sponsor entries as well as appNo strings; the check is a text match on the 7-character appNo). Status changes, renames and restores never announce a sponsorship again. Jonna saved the flow Dec 5, 2026; its first run read the 45 and found nothing new.

Saved, and not saved (December 5, 2026): `UNS` holds the three record panels (`drawer`, `bill-drawer`, `lead-drawer`). `unsBase` records each panel's field values ([data-key], [data-bkey], [data-lkey], and the prospect's new note) when it is drawn (and again 0.3 s later unless someone typed, so a field filled by script isn't an edit); `unsDirty` compares. `saveState` shows Saving..., the green "Saved" button for 2.5 s and a lasting "Saved at". Every close a person makes goes through `askUnsaved(panel, then)`, which opens the `#uns-dlg` pop-up (Save Changes, Discard Changes, Keep Editing) when there are changes not saved; `unsGuard` does the same before opening another company. Save Changes on a summit sponsorship marks it in `unsClosedIds` so the save doesn't open it again. `beforeunload` asks when any panel has changes not saved. The checks' panel closers press Discard Changes when the pop-up asks.

Forward, Cc or Bcc an email to mismosponsor@mismo.org and it is logged on the sponsor or prospect it
is about, the way 360@ works for Member 360. The Power Automate flow **Sponsorship - mismosponsor
Mailbox** (Jonna's account) adds each email to `data/mailin.json` as `{docs:{<id>:{from, to, cc,
subject, received, html, mid, at, src}}}`. Any screen that can save (and the robot, hourly) takes
each new one (`db.claim`, so two screens never take the same email), finds the company by a known
contact email, then by email domain, and:

- one company: writes the email to `data/touchpoints.json` (`co` = `companyKey`, subject, from,
  a short summary, who forwarded it) and its whole text to `data/mailtext-YYYY-MM.json`
- several: marks it `need`, listed on the Pipeline under Emails to mismosponsor@ to pick one
- none, and a real company address: makes a prospect (`source: "Email to mismosponsor@"`), logs
  the email there, and lists it with Looks Right

The email's HTML is blanked once it is read, and a logged entry is trimmed from `mailin.json` after
60 days (its email stays on the timeline), so the file stays small. A first line `sponsor: Name` or
`[sponsor: Name]` in the subject picks the company. Free mail, automated senders and tools never
make a prospect. Every record's panel shows its company's Emails.

An automatic reply from MISMO staff (December 21, 2026): an out-of-office or other automatic reply from a staff address
that matches no company is set aside (`skipped`) instead of waiting for someone to pick a company.

## Sponsor benefits

Every sponsor that is Approved, Pending Payment, Paid, In Kind or Written Off gets a checklist
for each of its summits, from its tier: registrations (comp code), logo, the LinkedIn post,
attendee lists, the opportunity itself, and the tier's extras (chair drop, giveaway, Mic'd Up,
main-stage recognition). Each item has an owner and a due date counted from the summit's opening
day (`BENEFIT_TASKS` in index.html). The Benefits page lists them by summit and owner; each record
shows its own. Ticks are saved as one field per item (`bf:<summit>:<item>`), so two people never
overwrite each other. Items another system already does tick themselves:

- **Registrations:** from the comp code on the record.
- **Agenda:** never a to-do; approved sponsors go onto the website's agenda automatically (the
  Summit Sponsor Feed). Where Summit HQ has the sponsor marked on the agenda (read only: the person
  record on People for that summit's venue, or the sponsor card's Mark on Agenda), it says so. The
  venue for each summit is `hq` in `SUMMITS`.
- **Weekly registration list:** never a to-do; the "Registration List to Sponsors" flow sends it
  every Monday from seven weeks out.
- **Logo:** see below.

The Benefits page's To Do holds only what is late or due in the next 45 days (`BENEFIT_WINDOW`);
the rest is folded under Coming Later. Rosalyn works from Summit HQ only, so she is not an owner here.

The logo is not a task: the site's Summit Sponsor Feed (GitMISMO.github.io,
`sponsors/build-sponsors.mjs`) puts every approved sponsor on the website, with its
logo, within a few minutes of a save (see The Website Sponsor Signal below; its run every 10 minutes is the backup). The portal reads the feed's published list (`/sponsors/<summit>-2027.json`) and ticks the logo
from it. The only time it shows as a to-do is when the website lists a sponsor with its name but
no logo file; then the file is saved once in the site repo as `sponsors/logos/<company-name>.png`.
The checks use a made-up copy of that list in `tests/fixtures/sponsors/`.

## The Website Sponsor Signal (CN-022, November 24, 2026)

Whenever a save changes `data/applications.json` (a sponsor record or a status change) or a `data/logo-*.json`
copy, the sponsorship-data workflow **Website Sponsor Signal** (`.github/workflows/website-sponsor-signal.yml`)
sends `repository_dispatch` `sponsor-data-changed` to GitMISMO.github.io, which starts its Summit Sponsor Feed, so
the website shows the change within a few minutes. The feed also runs on its own every 10 minutes, day and night, as
the backup (CN-293, CN-335; it no longer watches sponsorship-data every 2 minutes). The workflow runs after
the save is on GitHub, so it never blocks or undoes a save. It uses the sponsorship-data repository secret
`WEBSITE_DISPATCH_TOKEN` (a fine-grained token for GitMISMO/GitMISMO.github.io only, Contents: Read and write; live
since Dec 1, 2026, expires Dec 2, 2027). A token that has expired or can't reach the site makes the run fail, which the
Failure Watcher reports.

## Activity history

`data/log.json` keeps the latest 300 entries; every entry is also kept for good in that month's
file, `data/log-YYYY-MM.json`, which nothing trims. Each record's History shows its entries, and
Show Full History reads the monthly files back to the month it was submitted.

## Likely spam

The Intake flow's address is in the public page, so anything can post to it. An application
that looks automated (the prospectus's hidden spam box filled in, sent within five seconds of
the page opening, no company or valid email, a web address in a name, the contract not agreed,
or a fourth application from one email in a day) is not made into a record. It is listed at the
top of the Pipeline with why it was held, for someone to **Take It In** or mark **Not a Sponsor**.
Nothing is deleted.

## The Registration Desk (Summit HQ, November 19, 2026)

Bernie works summit sponsorships from his Registration Desk in Summit HQ
(resources.mismo.org/summit-hq/?desk) and doesn't open the portal. The Desk reads
`data/applications.json` with the viewer's own sign-in (so Bernie, Amy and Kelly need view access to
the portal) and never writes to sponsorship-data. What he enters is kept in Summit HQ's data, in
`feed-desk-sponsor` (`{updatedAt, entries:{<application id>:{appNo, invoiceNumber, invoiceDate,
compCode, numComps, codeSentAt, codeSentTo, codeSentBy, followUps:[{on,by,at}], paymentReceivedDate,
amountPaid, by, at}}}`).
`applyDesk()` reads it (`/summit-hq/data/feed-desk-sponsor`, read only) and applies it: matched on
the id, then `appNo`; a missing field leaves the record alone; the order ID goes through
`applyRules` (Approved → Pending Payment); `codeSentAt` ticks `bf:<summit>:comps`; each follow-up not
seen before (its `at`, kept in `deskChases`) adds one to `followUpCount` and sets `lastFollowUpDate`
to the latest `on`; `paymentReceivedDate` (and `amountPaid` if given), for a payment MISMO Money never
sees (an MBA ACH payment, a credit memo), marks the record Paid the same as entering Payment Received
here, with the usual Payment Made email, and never touches a record already Paid. An entry is applied only when its newest `at` is later than `deskAppliedAt` on the
record, so it never overwrites a later edit made here. The history line starts "From the
Registration Desk". It runs whenever someone who can edit has the portal open (the feed is read
again every 15 minutes while the tab shows; CN-117) and in the hourly background work, which reads the feed from
GitMISMO/summit-hq-data with `SUMMIT_HQ_DATA_TOKEN` or else the data key; a key that can't read it
just leaves the entries for the next person who opens the portal, and the run summary says so.

**The Desk reads these field names; if one ever changes, tell Jonna:** event, status, company,
contactName, contactEmail, opportunity, amountDue, invoiceNumber, invoiceDate, compCode, numComps,
lastFollowUpDate, paymentReceivedDate, inKind.

## GitHub's hourly limit (CN-117, November 29, 2026)

Every app's relay calls share one GitHub account and its 5,000 calls an hour; on November 23 it ran out
and every app's saves failed until the hour reset. The portal used to re-read every file it had open every
20 seconds. Now (`POLL_TICK_MS`, `BUSY_MS`, `BUSY_IDLE_MS`, `QUIET_MS` and `BUSY_FILES` in `index.html`):

| What | How often |
| --- | --- |
| Busy files: applications, leads, outbox, outbox-sent, inbox, inbox-taken, log, mailin, touchpoints | every 2 minutes; every 3 when nobody has touched the page for 5 minutes |
| Everything else of its own (settings, companies, plans, webinars, health, prospects-removed, MISMO Money's two files) | every 15 minutes |
| Other systems' feeds (Registration Desk, MISMO Media) | every 15 minutes (were 5 and 10) |
| System Health's check, the version check | every 30 and 15 minutes, as before |
| Any of these while the tab is hidden | nothing; one catch-up read when it shows again (files not read in the last minute) |

A rate-limit answer from the relay (HTTP 429, error `RATE_LIMITED`, or a message containing "rate limit
exceeded") pauses every relay call from the page for 5 minutes, or until the reset time it gives
(`Retry-After`, `resetAt`/`reset`; never more than 65 minutes). A save that meets it stays on screen and is sent
again when the pause ends (`mutate` and `putOnce` wait it out with `rlWait`; nothing is taken back), with a quiet
line at the foot of the page (`#rl-line`) and a "leave this page?" prompt if the tab is closed before it saves.
A first read that meets it waits too, rather than showing "Couldn't finish". In practice,
`__practice.rateLimitNext(file, times, method, retryAfter)` forces the answer; the checks use it.

The GitHub jobs: the hourly robot's schedule is in the site repo (7 am to 7 pm Eastern, needed for intake and
payments); sponsorship-data's Member 360 Feed runs on changes plus once a day with GitHub's own job key, and the
Website Sponsor Signal runs only on changes, with WEBSITE_DISPATCH_TOKEN (it starts a job in another repository, which
GitHub's own key can't). None needed changing.

## Background work

New applications from the prospectuses, MISMO Money payments and prospects returning to the list
are all handled by the portal's own code when someone with edit access opens it. GitHub opens it
every hour, about 7 am to 7 pm Eastern, as "Sponsorship Robot", so these happen even on a day
nobody opens it. The schedule lives in the site repo (GitMISMO.github.io,
`.github/workflows/sponsorship-background.yml`), because that is where the data key is: it uses
`SPONSOR_DATA_TOKEN`, the same secret the Summit Sponsor Feed uses, and that key needs
Contents: Read and write on GitMISMO/sponsorship-data. Each run's summary (Actions tab,
"Sponsorship Background Work") says what it did.

The 8 am Eastern run also runs `tests/health.js`: the Availability and Intake flows answer, every
email the portal queued has been sent by the Team Emails flow, MISMO Money's payments are recent,
and the pages load. If anything has stopped, the run fails, and the Failure Watcher in mismo-connections
finds the failed run and decides whether Jonna needs to hear about it (CN-180).

## Practice copy

Add `?practice` to the address to try anything on test data, with nothing saved to the real
records and nobody emailed:

- resources.mismo.org/sponsorship/?practice
- resources.mismo.org/Sponsorship-Prospectus/?practice (and `spring-2027/?practice`, `fall-2027/?practice`)

An application submitted on a prospectus in practice shows up in the practice portal, so the
whole round trip can be tried. The orange bar at the top says what would have gone out, and
"Reset Test Data" starts over.

## Before publishing a change (people and Claude sessions)

1. Start from the current `index.html` on GitHub, never an older copy (see the note at the top
   of `index.html`).
2. Run the checks. They need Node and Playwright:

   ```
   cd tests
   npm install && npx playwright install chromium   # first time only
   node checks.js /path/to/Sponsorship-Prospectus
   ```

   Every check must pass. A check that fails says in plain words what broke.
3. Open the changed page with `?practice` and try the change by hand.
4. Publish: push to main. GitHub runs the same checks again (Checks and Publish) and puts the change live only
   if every one passes; a red X on the commit means one failed and nothing was published.

When you change how the portal or a prospectus behaves, add a check for it in `tests/checks.js`
so the next change can't quietly undo it.

## Outbox stays small (CN-721, December 21, 2026)

Approved by Jonna (Dec 18, Failure Watcher rule). A payment reminder's invoice PDF is no longer stored in the outbox
entry (`data/outbox.json` `docs`): the entry holds `attachmentRefs` ([{Name, store}] pointing at the record's
`data/invoice-<record id>.json`), and the portal puts the bytes only into the `list` copy the Team Emails flow reads, so
they are stored once. Once the flow records the email sent, the portal clears both the reference and the bytes
(`chaseTrim`). Sent emails older than 30 days move out of the live outbox into one file per month,
`data/outbox-YYYY-MM.json` (`outboxArchive`), written before they are taken out. Nothing people see changes.
