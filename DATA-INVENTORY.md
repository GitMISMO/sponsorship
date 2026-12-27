# Sponsorship Portal Data Inventory

One page, written Dec 12, 2026 (To Rock Solid item spon-inventory) under GitMISMO/mismo-connections
`DATA-RETENTION.md` (Jonna, Dec 5, 2026: 5 years without activity; 2 years for email-only contacts).
Writing this changed no data and cleared nothing.

## Where the personal data is

The portal's records are in the private repository GitMISMO/sponsorship-data, folder `data/`, reached through the
save relay. This repository (GitMISMO/sponsorship) holds only code and made-up practice data
(`practice-data.json`, every person in it fictional), so it holds no real personal data.

| File (in sponsorship-data `data/`) | Personal data |
| --- | --- |
| `applications.json` | Sponsor contact name and email, billing name, signer name (acceptanceName), staff names on history |
| `inbox.json`, `inbox-taken.json` | Prospectus intake rows: contact name, email, phone, signer name and title |
| `leads.json`, `prospects-removed.json` | Prospect contact name, owner (staff), history notes |
| `workgroups.json` | Contact name and email, sponsor name and address |
| `others.json`, `webinars.json` | Billing name, Aptify customer ID |
| `outbox.json`, `outbox-sent.json`, `outbox-YYYY-MM.json` (sent emails over 30 days old) | Queued emails: contact name and email, recipient names, staff who queued |
| `touchpoints.json` | Names and email addresses of people on logged emails, summaries |
| `mailin.json`, `mailtext-YYYY-MM.json` | Emails sent to mismosponsor@: from, to, cc, subject, text |
| `log.json`, `log-YYYY-MM.json` | Activity log: staff names and what they did |
| `invoice-*.json` | Invoice PDFs (money records, not covered by the rule) |
| `feed-member360.json`, `member-360/feed-member360.json` | Copies for Member 360: company names, contacts' activity (derived, rewritten from the files above) |
| `logo-*.json`, `maillogo-*.json`, `companies.json` | Company logos (no personal data) |
| `health*.json`, `hq-announced.json`, `mismo-money-*.json` | No personal data (system status; MISMO Money files are money records) |

## What counts as activity here

A sponsor or prospect applying, being invoiced or paying, signing a contract, an email to or from them logged on their
record, or staff adding or editing their record or contact. Any of these restarts the 5 years. Contacts known only
from an email to mismosponsor@ (no application, record or other activity) are the 2-year, email-only group.

## How long it is kept today

Nothing is cleared yet; records are kept until someone removes them. The only trimming is of logs: `log.json` keeps
the latest 300 entries, `mailin.json` blanks the email HTML once read and trims logged entries after 60 days, and
the activity log and email text are one file per month. Sponsor money records (invoices, payments) and signed
contracts are outside the rule.

## How many people the rule would clear now

**0 people** (checked Dec 12, 2026). The oldest activity in any file is Feb 27, 2024 (a workgroup sponsorship), far
inside 5 years (the cut-off would be Dec 12, 2021). The oldest email-only contact record dates from Nov 19, 2026,
inside 2 years. Nothing is due to be cleared before Feb 2029.
