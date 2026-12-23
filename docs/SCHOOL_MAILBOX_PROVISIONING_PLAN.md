# Provisional school and student mailbox provisioning

**On hold — December 24, 2026.** David wants a school/student email inbox only
if the school approves. Do not build a mailbox schema, provider adapter, invite
or provision live accounts, change DNS/MX records, obtain credentials, or
advertise working mailboxes until the school makes that decision.

The existing email notification/reset service sends transactional messages.
It does not provide hosted student inboxes. Existing portal email and password
remain as-is, and a student's school admission does not automatically authorize
creating a mailbox.

## School decisions before engineering

- Does the school want mailboxes for students, staff or both? Confirm eligible
  records, whether mailboxes will be optional, the approved email domain and
  naming/collision rules.
- Which school-controlled email provider and subscription/education licensing
  will the school choose? Confirm provider ownership, costs, storage, allowed
  external mail and retention/export policy. Do not assume entitlement or free
  licensing.
- Confirm the school-authorized account administrators, who may request, approve,
  provision, suspend and deprovision an account, and what happens on graduation,
  withdrawal, staff departure, or duplicate records. Obtain approval for DNS and
  access changes before applying them.
- Decide account activation, recovery, consent, authentication/MFA and
  password/reset process with the provider. Never display administrator or student
  passwords, API credentials or inbox messages to HODs or other portal users.
  Academic HOD permission remains limited to departmental records.
- Keep school-owned mailbox identity separate from any Drive archive OAuth
  account unless the school explicitly approves that relationship.

## Safe future release sequence

1. Document school approval and provider requirements; record whether mail is
   separate sign-in via the provider or a narrowly scoped approved integration.
2. Add a configurable readiness gate that is off by default, and separate
   permission-checked provisioning requests. Associate students only with their
   confirmed school-owned record and programme/department/session as applicable.
   Never expose another student's identity or mailbox. Allow staff eligibility
   only if separately approved.
3. Implement an audited, idempotent request lifecycle with unique address
   allocation, administrator confirmation, queued provisioning and provider
   verification. A submitted or failed request is **not** an existing mailbox.
   Store only provider-issued identifiers and minimum metadata; do not store
   email content or credentials in the school application.
4. Keep provider credentials on the backend in a secure secret store. Test
   collisions, duplicate requests, eligibility, scope, retries, revocation and
   failure messaging against a mock adapter and isolated database. Test mobile
   student status views with fictional records.
5. Obtain approval for provider access, licensing, DNS and actual account
   creation, then verify a non-sensitive test-only school mailbox with the
   authorized operator. Deactivate or suspend only under approved lifecycle
   policy; retain audit history.
6. Only show a student/staff sign-in shortcut and enable provisioning once the
   chosen school provider has verified account creation. Never simulate inboxes
   or report mail delivery/receipt merely because the portal records a request.

No provider, email addresses, mailbox accounts, invitations, credentials or
production data have been created or accessed as part of this planning work.
Parent portal implementation also remains on hold independently.
