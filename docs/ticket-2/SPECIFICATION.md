# Ticket 2 — Create the index page

The public-facing landing page for the service and the post-login routing that directs each user type to the correct place.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) § "User journey overview".

## Goal

After this ticket, a user who navigates to `/` sees a GOV.UK-standard service start page. From there they can start a new citizen application.

The page communicates what the service does, who can use it, and what they'll need. It follows the [GOV.UK Start page pattern](https://design-system.service.gov.uk/patterns/start-using-a-service/).

## Pages

### 1. Service start page — `GET /`

The unauthenticated entry point. Uses `_layouts/citizen.njk` (GOV.UK chrome, no XUI header).

#### Content (English)

**Heading (h1):** Apply to join HMCTS as a developer

**Introductory paragraph:**
Use this service to:
- apply to become a developer at HMCTS
- provide a supporting statement for another developer's application
- review and decide applications (caseworkers only)

**"Before you start" section (h2):**
You'll need:
- your name, date of birth, and address
- details of any previous employment at HMCTS
- a summary of your development experience
- two existing HMCTS developers who can sponsor your application

**Start button:** "Start now" → links to `/apply-to-join-hmcts` (the citizen start/eligibility page).


#### Content (Welsh)

**Heading (h1):** Gwneud cais i ymuno â HMCTS fel datblygwr

**Introductory paragraph:**
Defnyddiwch y gwasanaeth hwn i:
- wneud cais i ddod yn ddatblygwr yn HMCTS
- darparu datganiad cefnogi ar gyfer cais datblygwr arall
- adolygu a phenderfynu ar geisiadau (gweithwyr achos yn unig)

**"Cyn i chi ddechrau" section (h2):**
Bydd angen:
- eich enw, dyddiad geni, a chyfeiriad
- manylion unrhyw gyflogaeth flaenorol yn HMCTS
- crynodeb o'ch profiad datblygu
- dau ddatblygwr HMCTS presennol a all noddi eich cais

**Start button:** "Dechrau nawr" → `/apply-to-join-hmcts`


#### Behaviour

- No authentication required to view this page.
- If a user is already signed in (session contains `user`), this page still renders normally — it does not auto-redirect. The user can choose their path.
- The start button takes the citizen to `/apply-to-join-hmcts` which is the existing start page (ticket 6 will implement the full journey with the new schema; for now it works against the existing scaffold).

## Template

The `index.njk` template at `src/pages/index.njk` replaces the existing basic version.

Structure:
```
{% extends "_layouts/citizen.njk" %}

{% block content %}
  two-thirds column layout:
    h1, intro bullet list, start button (govukButton with isStartButton: true)
    h2 "Before you start" + bullet list
{% endblock %}
```

Uses GOV.UK Design System components:
- `govukButton` macro with `isStartButton: true` for the green arrow button
- Standard `govuk-list govuk-list--bullet` for bullet lists
- `govuk-grid-row` / `govuk-grid-column-two-thirds` / `govuk-grid-column-one-third` for the two-column layout

## Handler

`src/pages/index.ts` exports `GET` only (no POST). Passes English and Welsh content objects to the template. No database access, no session dependency.

## Accessibility

- Page title follows pattern: `"Apply to join HMCTS as a developer - Apply to join HMCTS - GOV.UK"`
- Start button uses `role="button"` and `draggable="false"` per GOV.UK pattern
- Language toggle accessible via the existing govuk header component
- All content available in Welsh
- Meets WCAG 2.2 AA — semantic headings, sufficient contrast (inherited from govuk-frontend)

## Out of scope

- Login flow / IDAM integration — Ticket 3
- Citizen dashboard (what happens after sign-in if user already has a case) — Ticket 7
- Solicitor / caseworker page changes — Tickets 9–12
- Phase banner / feedback form — already wired globally via `configureGovuk()`

## Acceptance

- `GET /` returns 200 with the GOV.UK start page pattern
- Page renders correctly in English and Welsh (language toggle works)
- "Start now" button navigates to `/apply-to-join-hmcts`
- No JavaScript errors in console
- Page passes axe accessibility checks (no violations at AA level)
- Template uses GOV.UK Design System macros (not hand-rolled HTML for interactive components)
