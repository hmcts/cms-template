# Purpose

Exemplar HMCTS Case Management System to demonstrate:
 - multiple user types in a single system (citizen, solicitor and caseworker)
 - locally managed case data with a proxy CCD case
 - fine-grained row and field level access control built around IDAM roles and Role Assignment Service case roles
 - auditing built into the database client
 - user journeys with branching questions that skips some pages (changing your answer would have to clear data)

# Overview

A mock HMCTS service that allows users to apply to become a developer at HMCTS. 

Developers can apply to join HMCTS by entering their name, date of birth, address, whether they have previously worked at HMCTS (if yes ask for dates) and experience. Then they should select two existing developers to sponsor them. When selecting a developer to provide a supporting statement it should list all developers with a case in the APPROVED state.

When the Application is started we should create a shell case in CCD. The user should get [CREATOR] role (I think this happens by default in CCD). The local case and CCD case should be in a state of DRAFT.

Once the Application is submitted each sponsor developer is assigned the [SPONSOR] role on the case (capacity only — *which* sponsor a user is is recorded by the service in the `case_party` table, not in the role). [SPONSOR] gives limited Read access to the Application (applicant name, experience but not address, date of birth). The case state then changes to AWAITING_SPONSOR.

Citizen users with the [SPONSOR] role should see any cases they have access to in an AWAITING_SPONSOR state. They can then start a user journey to endorse an application. Once all sponsor parties have provided an endorsement then the case moves to AWAITING_REVIEW.

Solicitors should also follow the application process on behalf of a developer. It can be a condensed version of the citizen journey with all questions on one page.

Caseworkers will then review the case and approve or deny the application. 

# Data structure

A rough, skeleton, brain dump of some elements of the local data structure. Not to be taken as literal. 

Case (local case)
  Application
    question fields from frontend
    date_submitted
    state
    SolicitorDetails (optional, only used if application created by solicitor)
      ...
  Applicant
    first_name
    last_name
    Address
      ..
    ...
  State (DRAFT|AWAITING_SPONSOR|AWAITING_REVIEW|APPROVED|REJECTED)
  SupportingStatement[]
  Review
    outcome
    outcome_reason
    date

Role

CaseRoleAccess (not sure what this looks like, to be defined) 

CaseAuditEvent
  id
  user_id
  case_id

CaseAuditEventDiff
  case_audit_event_id
  table
  field
  action (C, U, D)
  before
  after

CcdCaseView (local view of the case data that gets mirrored into the CCD case)
  first_name
  last_name
  state
  ccd_ref

# Roles

## User Roles

Used to determine access to pages:

citizen
solicitor

Used to determine access to pages and also grants CRUD access to cases:

caseworker

## Case Roles

Fine grained access control to case and columns and specific rows. Case roles are **capacity** — never numbered:

[CREATOR]
[SPONSOR]

Which sponsor a user is (party membership) is data the service owns in the `case_party` table, passed to the database as `app.party_ids` — not a role. See [`role-rework/SPECIFICATION.md`](role-rework/SPECIFICATION.md) and [`ACCESS_CONTROL.md`](ACCESS_CONTROL.md).

e.g. [SPONSOR] has R access to Application.first_name / Application.last_name / experience, C on SupportingStatement, and RUD on the SupportingStatement tagged with *their own* `case_party` id (`@row-party` — `party_id = ANY(app_parties())`). [CREATOR] has CRUD access to everything on Application.


# Access control

We do not store what users have what roles on a case, that lives in the Role Assignment Service. We should only ever store a user ID for audit purpose. We do store what roles have access to which rows and fields. 

See `docs/ACCESS_CONTROL.md` for the three-gate model and `docs/CASE_FIELD_ACCESS.md` for the Postgres-level detail.

# Case storage and synchronisation

The local service is the system of record for cases. A proxy case is created in CCD to provided a centralised view of the cases in this system. The local database has a data structure CcdCaseView that is used to sync data into CCD. When we update the Case/Application fields that occur in the CcdCaseView we will also send an update request to CCD so changes are reflected there.

Data should be persisted in the local database on every page submit so that users can save and continue the Application. Applications are essentially a draft/working data of the case and when they are submitted the data should be copied into the main Case data as final.

# Auditing

See `docs/ACCESS_CONTROL.md` for the three-gate model and `docs/CASE_FIELD_ACCESS.md` for the Postgres-level detail.

# User journey overview

## Citizen

Logging in as a citizen 
 - if there is no case then they start the application process
 - if there is a a case with an incomplete application they see a summary page and can continue the journey
 - if there is a case with a complete application they see a dashboard where their case status is displayed and they can see any applications they have been asked to vouch for. Vouching for a developer starts another user journey where you review a subsection if their case details that you have access too, and you then complete a supporting statement. 

You should be able to view your supporting statement but not the other developers. This will demonstrate row level access control

## Solicitor

If you hit a solicitor page and you're not logged in you should be redirected to the xui login. 
 - you can use the xui create case button, we will redirect to our solicitor create application journey, for now we can just make our own and manually go there
 - existing cases will be visible on the case list
 - we will need a basic case view page in the solicitor section to view a past application. Again for now we can just build the page and worry about how we redirect out of xui later

## Caseworker

If you hit a solicitor page and you're not logged in you should be redirected to the xui login. 
 - existing cases will be visible on the case list
 - you can then for cases in the AWAITING_REVIEW state you should have a Review action button to start the review case user journey

# Tickets

1. Prepare the data-structures and extended Prisma generator and client
2. Create an index page
3. Create the log in flow and redirect for each user type (to a holding page). Create middleware to set user on req, create middleware for requireRole to protect pages, create middleware requireCaseState to ensure user can only edit Application in DRAFT state
4. Create a middleware that creates scoped Prisma client (by user role and case ID) and sets it on req
5. Create a skeleton CCD case type based off the CcdCaseView, State and Role tables. Create a client to create and update a case. Implement get roles from RAS
6. Implement the Citizen application journey (including continue a draft application)
7. Implement the Citizen dashboard.
8. Implement the Citizen sponsor journey
9. Implement the Solicitor application journey
10. Implement the Solicitor case view
11. Implement Caseworker case view 
12. Implement Caseworker review application 
13. Implement auditing

For the tickets with pages be sure to specify all the content in English and Welsh, zod validation rules, page access control (which roles are required), case state access control. 

# Non-goals

Future features, out of scope for now:
 - jailbreaking XUI, just assume it can be done, we'll work out the mechanism later
 - work allocation integration
 - supporting documents (upload/download)
 - caseworkers can query supporting statements and send messages back and forth with sponsors
 - gov notify integration
