import type { SystemOperationEnvironment } from "@/lib/system/operations/read-system-context-registration"
import { Hono } from "hono"
import * as accounts from "@/routes/system.accounts"
import * as accountsAccountId from "@/routes/system.accounts.$accountId"
import * as accountsAccountIdIdentities from "@/routes/system.accounts.$accountId.identities"
import * as accountsAccountIdIdentitiesIdentityId from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as accountsAccountIdPasskeyEnrollments from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as accountsAccountIdPasswordCredentials from "@/routes/system.accounts.$accountId.password-credentials"
import * as accountsAccountIdRoleBindings from "@/routes/system.accounts.$accountId.role-bindings"
import * as accountsAccountIdRoleBindingsBindingId from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as attachments from "@/routes/system.attachments"
import * as attachmentsAttachmentId from "@/routes/system.attachments.$attachmentId"
import * as attachmentsAttachmentIdPreservations from "@/routes/system.attachments.$attachmentId.preservations"
import * as attachmentsAttachmentIdPreservationsPreservationIdRelease from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as attachmentsPurgeUnlinked from "@/routes/system.attachments.purge-unlinked"
import * as auditDisclosurePolicies from "@/routes/system.audit-disclosure-policies"
import * as auditEvents from "@/routes/system.audit-events"
import * as auditEventsEventId from "@/routes/system.audit-events.$eventId"
import * as authPasswordReset from "@/routes/system.auth.password.reset"
import * as batchJobs from "@/routes/system.batch-jobs"
import * as bootstrap from "@/routes/system.bootstrap"
import * as browserLoginCodes from "@/routes/system.browser-login-codes"
import * as browserSessions from "@/routes/system.browser-sessions"
import * as cliAuthorizationCallback from "@/routes/system.cli-authorization-callback"
import * as cliAuthorizations from "@/routes/system.cli-authorizations"
import * as cliSessions from "@/routes/system.cli-sessions"
import * as connectors from "@/routes/system.connectors"
import * as connectorsConnectorId from "@/routes/system.connectors.$connectorId"
import * as deadLetters from "@/routes/system.dead-letters"
import * as deadLettersDeadLetterIdRequeue from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as deliveries from "@/routes/system.deliveries"
import * as deliveriesDeliveryId from "@/routes/system.deliveries.$deliveryId"
import * as health from "@/routes/system.health"
import * as identitySessions from "@/routes/system.identity-sessions"
import * as inboxMessagesMessageId from "@/routes/system.inbox-messages.$messageId"
import * as integrationExchanges from "@/routes/system.integration-exchanges"
import * as integrationExchangesExchangeId from "@/routes/system.integration-exchanges.$exchangeId"
import * as integrationExchangesExchangeIdReconciliations from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as machineSessions from "@/routes/system.machine-sessions"
import * as notifications from "@/routes/system.notifications"
import * as notificationsId from "@/routes/system.notifications.$notification"
import * as notificationsUnreadCount from "@/routes/system.notifications.unread-count"
import * as oauthMcpGrants from "@/routes/system.oauth.mcp-grants"
import * as passkeyRecoveries from "@/routes/system.passkey-recoveries"
import * as preservedRecords from "@/routes/system.preserved-records"
import * as preservedRecordsRecordIdContent from "@/routes/system.preserved-records.$recordId.content"
import * as preservedRecordsRecordIdDossier from "@/routes/system.preserved-records.$recordId.dossier"
import * as principals from "@/routes/system.principals"
import * as principalsPrincipalId from "@/routes/system.principals.$principalId"
import * as principalsPrincipalIdMachineCredentials from "@/routes/system.principals.$principalId.machine-credentials"
import * as principalsPrincipalIdMachineCredentialsCredentialId from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as proposalsNumberVersionsVersion from "@/routes/system.proposals.$number.versions.$version"
import * as roles from "@/routes/system.roles"
import * as rolesRoleId from "@/routes/system.roles.$roleId"
import * as sessions from "@/routes/system.sessions"
import * as stepUpGrants from "@/routes/system.step-up-grants"

// `pnpm run gen:app` の生成物。手で編集せず、routeは所有モジュールのroutesへ足す。
export const systemPreDatabaseRoutes = new Hono<SystemOperationEnvironment>().get(
  "/health",
  ...health.GET,
)

export const systemPublicRoutes = new Hono<SystemOperationEnvironment>()
  .get("/accounts", ...accounts.GET)
  .post("/accounts", ...accounts.POST)
  .get("/accounts/:accountId", ...accountsAccountId.GET)
  .patch("/accounts/:accountId", ...accountsAccountId.PATCH)
  .get("/accounts/:accountId/identities", ...accountsAccountIdIdentities.GET)
  .post("/accounts/:accountId/identities", ...accountsAccountIdIdentities.POST)
  .get("/accounts/:accountId/identities/:identityId", ...accountsAccountIdIdentitiesIdentityId.GET)
  .delete(
    "/accounts/:accountId/identities/:identityId",
    ...accountsAccountIdIdentitiesIdentityId.DELETE,
  )
  .post("/accounts/:accountId/passkey-enrollments", ...accountsAccountIdPasskeyEnrollments.POST)
  .patch("/accounts/:accountId/password-credentials", ...accountsAccountIdPasswordCredentials.PATCH)
  .get("/accounts/:accountId/role-bindings", ...accountsAccountIdRoleBindings.GET)
  .post("/accounts/:accountId/role-bindings", ...accountsAccountIdRoleBindings.POST)
  .delete(
    "/accounts/:accountId/role-bindings/:bindingId",
    ...accountsAccountIdRoleBindingsBindingId.DELETE,
  )
  .post("/attachments", ...attachments.POST)
  .post("/attachments/purge-unlinked", ...attachmentsPurgeUnlinked.POST)
  .get("/attachments/:attachmentId", ...attachmentsAttachmentId.GET)
  .get("/attachments/:attachmentId/preservations", ...attachmentsAttachmentIdPreservations.GET)
  .post("/attachments/:attachmentId/preservations", ...attachmentsAttachmentIdPreservations.POST)
  .post(
    "/attachments/:attachmentId/preservations/:preservationId/release",
    ...attachmentsAttachmentIdPreservationsPreservationIdRelease.POST,
  )
  .get("/audit-disclosure-policies", ...auditDisclosurePolicies.GET)
  .post("/audit-disclosure-policies", ...auditDisclosurePolicies.POST)
  .get("/audit-events", ...auditEvents.GET)
  .get("/audit-events/:eventId", ...auditEventsEventId.GET)
  .post("/auth/password/reset", ...authPasswordReset.POST)
  .patch("/auth/password/reset", ...authPasswordReset.PATCH)
  .get("/batch-jobs", ...batchJobs.GET)
  .post("/bootstrap", ...bootstrap.POST)
  .post("/browser-login-codes", ...browserLoginCodes.POST)
  .post("/browser-sessions", ...browserSessions.POST)
  .get("/cli-authorization-callback", ...cliAuthorizationCallback.GET)
  .get("/cli-authorizations", ...cliAuthorizations.GET)
  .post("/cli-sessions", ...cliSessions.POST)
  .get("/connectors", ...connectors.GET)
  .post("/connectors", ...connectors.POST)
  .patch("/connectors/:connectorId", ...connectorsConnectorId.PATCH)
  .get("/dead-letters", ...deadLetters.GET)
  .post("/dead-letters/:deadLetterId/requeue", ...deadLettersDeadLetterIdRequeue.POST)
  .get("/deliveries", ...deliveries.GET)
  .post("/deliveries", ...deliveries.POST)
  .patch("/deliveries/:deliveryId", ...deliveriesDeliveryId.PATCH)
  .post("/identity-sessions", ...identitySessions.POST)
  .patch("/inbox-messages/:messageId", ...inboxMessagesMessageId.PATCH)
  .get("/integration-exchanges", ...integrationExchanges.GET)
  .post("/integration-exchanges", ...integrationExchanges.POST)
  .get("/integration-exchanges/:exchangeId", ...integrationExchangesExchangeId.GET)
  .patch("/integration-exchanges/:exchangeId", ...integrationExchangesExchangeId.PATCH)
  .get(
    "/integration-exchanges/:exchangeId/reconciliations",
    ...integrationExchangesExchangeIdReconciliations.GET,
  )
  .post(
    "/integration-exchanges/:exchangeId/reconciliations",
    ...integrationExchangesExchangeIdReconciliations.POST,
  )
  .post("/machine-sessions", ...machineSessions.POST)
  .get("/notifications", ...notifications.GET)
  .post("/notifications", ...notifications.POST)
  .patch("/notifications", ...notifications.PATCH)
  .get("/notifications/unread-count", ...notificationsUnreadCount.GET)
  .get("/notifications/:notification", ...notificationsId.GET)
  .patch("/notifications/:notification", ...notificationsId.PATCH)
  .delete("/notifications/:notification", ...notificationsId.DELETE)
  .post("/passkey-recoveries", ...passkeyRecoveries.POST)
  .get("/preserved-records", ...preservedRecords.GET)
  .get("/preserved-records/:recordId/content", ...preservedRecordsRecordIdContent.GET)
  .get("/preserved-records/:recordId/dossier", ...preservedRecordsRecordIdDossier.GET)
  .get("/principals", ...principals.GET)
  .post("/principals", ...principals.POST)
  .get("/principals/:principalId", ...principalsPrincipalId.GET)
  .patch("/principals/:principalId", ...principalsPrincipalId.PATCH)
  .get(
    "/principals/:principalId/machine-credentials",
    ...principalsPrincipalIdMachineCredentials.GET,
  )
  .post(
    "/principals/:principalId/machine-credentials",
    ...principalsPrincipalIdMachineCredentials.POST,
  )
  .delete(
    "/principals/:principalId/machine-credentials/:credentialId",
    ...principalsPrincipalIdMachineCredentialsCredentialId.DELETE,
  )
  .get("/proposals/:number/versions/:version", ...proposalsNumberVersionsVersion.GET)
  .get("/roles", ...roles.GET)
  .post("/roles", ...roles.POST)
  .get("/roles/:roleId", ...rolesRoleId.GET)
  .patch("/roles/:roleId", ...rolesRoleId.PATCH)
  .delete("/roles/:roleId", ...rolesRoleId.DELETE)
  .post("/sessions", ...sessions.POST)
  .patch("/sessions", ...sessions.PATCH)
  .delete("/sessions", ...sessions.DELETE)
  .post("/step-up-grants", ...stepUpGrants.POST)

export const systemAuditedRoutes = new Hono<SystemOperationEnvironment>().post(
  "/oauth/mcp-grants",
  ...oauthMcpGrants.POST,
)
