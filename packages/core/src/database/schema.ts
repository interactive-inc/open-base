import {
  appEvents,
  appAuditQueue,
  appAuditVerification,
  appHistoryExceptions,
  appExceptionActions,
  appAuditReceipts,
  appAgentGrants,
  appAgentRevocations,
  appMigrationRows,
  appVersions,
  appPublications,
  appFields,
  appRecords,
  appValues,
  appRecordLinks,
  appEmployeeLinks,
} from "@/database/schema/app/collection/apps"
import { companyWorkforceConnectionCompletions } from "@/database/schema/company/workforce/connections"
import { companyCalendarDays } from "@/database/schema/company/workforce/calendar"
import {
  companyAuditAppendGuard,
  companyAuditEventAppends,
} from "@/database/schema/company/audit/audit-appends"
import { offeringCatalogRevisions } from "@/database/schema/catalog/offering/offerings"
import { customerCatalogRevisions } from "@/database/schema/party/counterparty/customers"
import { contactCatalogRevisions } from "@/database/schema/party/contact/contacts"
import { responseCatalogRevisions } from "@/database/schema/talent/survey/responses"
import { surveyCatalogRevisions } from "@/database/schema/talent/survey/surveys"
import { meetingCatalogRevisions } from "@/database/schema/talent/meeting/meetings"
import { developmentCatalogRevisions } from "@/database/schema/talent/development/development"
import { articleCatalogRevisions } from "@/database/schema/knowledge/document/library"
import { leaveCatalogRevisions } from "@/database/schema/attendance/leave/leave"
import { scheduleCatalogRevisions } from "@/database/schema/attendance/schedule/schedules"
import { shiftCatalogRevisions } from "@/database/schema/attendance/shift/shifts"
import { assetCatalogRevisions } from "@/database/schema/asset/equipment/inventory"
import { bookingCatalogRevisions } from "@/database/schema/asset/booking/bookings"
import { recognitionCatalogRevisions } from "@/database/schema/talent/recognition/recognition"
import { orderCatalogRevisions } from "@/database/schema/commerce/order/orders"
import { quotationCatalogRevisions } from "@/database/schema/commerce/quotation/quotations"
import { activityCatalogRevisions } from "@/database/schema/commerce/activity/activities"
import { opportunityCatalogRevisions } from "@/database/schema/commerce/opportunity/opportunities"
import {
  clientProjectRecords,
  clientProjectRevisions,
} from "@/database/schema/work/project/projects"
import { workExecutionDefinitions, workExecutionRuns } from "@/database/schema/work/routine/work"
import { employmentPeriodVersions } from "@/database/schema/company/employment/employment-periods"
import { employments, employmentAttributes } from "@/database/schema/company/employment/employment"
import { organizationLifecycleState } from "@/database/schema/company/organization/lifecycle"
import {
  organizationChangeOperations,
  organizationUnits,
  organizationUnitPeriodVersions,
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@/database/schema/company/organization/organization"
import {
  companyOrganizationResourceBindings,
  companyOrganizationResourceAdoptions,
  companyResponsibilitySourceAdoptions,
  companyResponsibilitySourceCutovers,
} from "@/database/schema/company/organization/resources"
import {
  personnelActions,
  employeeStatusPeriodVersions,
  employeeLifecycleRevisions,
  personnelActionRequests,
  lifecycleOutbox,
} from "@/database/schema/company/personnel/employee-lifecycle"
import { companyGradeAwardArchives } from "@/database/schema/company/personnel/grade-awards"
import { personnelAnnotations } from "@/database/schema/company/personnel/personnel-annotation"
import { accountEmployeeLinks } from "@/database/schema/company/profile/account-employee-links"
import {
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
} from "@/database/schema/company/profile/profiles"
import {
  reviewCycles,
  reviewSheets,
  reviewSheetRevisions,
} from "@/database/schema/talent/review/review"
import {
  auditLogs,
  auditBatchDecisions,
  auditEventEmployeeContexts,
} from "@/database/schema/company/audit/audit"
import {
  companyOrganizations,
  companyResourceHeads,
  companyResourceRevisions,
  companyCommandReceipts,
} from "@/database/schema/company/revision/journal"
import {
  companyWorkforceResourceBindings,
  companyEmployeeResourceAdoptions,
  companyDefinitionResourceAdoptions,
} from "@/database/schema/company/workforce/resource-bindings"
import {
  companyBootstrapReceipts,
  companyProfileChangeReceipts,
} from "@/database/schema/company/organization/receipts"
import { employees } from "@/database/schema/company/workforce/employee"
import {
  systemWorkItems,
  systemWorkItemRevisions,
  systemWorkEvidence,
} from "@/database/schema/work/task/system-work-item"
import {
  systemAttachments,
  systemAttachmentPreservations,
} from "@/database/schema/system/attachment/system-attachment"
import {
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
} from "@/database/schema/system/audit/audit"
import {
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
} from "@/database/schema/system/authorization/roles"
import { systemBatchJobs } from "@/database/schema/system/delivery/batch-jobs"
import {
  systemJobs,
  systemOutboxMessages,
  systemInboxMessages,
  systemDeadLetters,
} from "@/database/schema/system/delivery/system-delivery"
import { systemOperationReceipts } from "@/database/schema/system/delivery/system-operation-receipt"
import {
  systemAccounts,
  systemIdentityBindings,
  systemIdentityProfiles,
  systemPasswordCredentials,
  systemPasswordResetChallenges,
  systemAuthenticationAttempts,
  systemSessions,
  systemIdentityLoginTokens,
  systemCliLoginStates,
  systemCliLoginCodes,
  systemBrowserLoginCodes,
  systemTotpCredentials,
  systemTotpLoginChallenges,
  systemOidcAuthorizationCodes,
  systemOidcAccessTokens,
  systemPasskeyEnrollments,
} from "@/database/schema/system/identity/system-core"
import {
  systemAccountInvitations,
  systemBootstrapState,
} from "@/database/schema/system/authorization/access-setup"
import {
  systemPrincipals,
  systemMachineCredentials,
  systemStepUpGrants,
} from "@/database/schema/system/identity/system-principal"
import {
  systemConnectors,
  systemIntegrationExchanges,
  systemExternalAssertions,
  systemReconciliationRuns,
  systemReconciliationItems,
} from "@/database/schema/system/integration/system-integration"
import {
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
} from "@/database/schema/system/notification/notifications"
import {
  systemDelegationProcedureScopes,
  systemDelegationNumbers,
} from "@/database/schema/system/workflow/system-procedure-delegation"
import {
  systemProcedureDefinitions,
  systemProcedureNumbers,
  systemProcedureDefinitionRevisions,
  systemProposalSeries,
  systemProposals,
  systemProposalNumbers,
  systemProposalCases,
} from "@/database/schema/system/workflow/system-procedure"
import {
  systemCases,
  systemDecisionTasks,
  systemDecisionTaskCandidates,
  systemDecisionTaskExclusions,
  systemDelegations,
  systemHumanAttestations,
  systemExecutionAuthorizations,
} from "@/database/schema/system/workflow/system-workflow"
import * as systemRelations from "@/database/relations/system"
import * as companyRelations from "@/database/relations/company"

export const schema = {
  appEvents,
  appAuditQueue,
  appAuditVerification,
  appHistoryExceptions,
  appExceptionActions,
  appAuditReceipts,
  appAgentGrants,
  appAgentRevocations,
  appMigrationRows,
  appVersions,
  appPublications,
  appFields,
  appRecords,
  appValues,
  appRecordLinks,
  appEmployeeLinks,
  companyWorkforceConnectionCompletions,
  companyCalendarDays,
  companyAuditAppendGuard,
  companyAuditEventAppends,
  offeringCatalogRevisions,
  customerCatalogRevisions,
  contactCatalogRevisions,
  responseCatalogRevisions,
  surveyCatalogRevisions,
  meetingCatalogRevisions,
  developmentCatalogRevisions,
  articleCatalogRevisions,
  leaveCatalogRevisions,
  scheduleCatalogRevisions,
  shiftCatalogRevisions,
  assetCatalogRevisions,
  bookingCatalogRevisions,
  recognitionCatalogRevisions,
  orderCatalogRevisions,
  quotationCatalogRevisions,
  activityCatalogRevisions,
  opportunityCatalogRevisions,
  clientProjectRecords,
  clientProjectRevisions,
  workExecutionDefinitions,
  workExecutionRuns,
  employmentPeriodVersions,
  employments,
  employmentAttributes,
  organizationLifecycleState,
  organizationChangeOperations,
  organizationUnits,
  organizationUnitPeriodVersions,
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
  companyOrganizationResourceBindings,
  companyOrganizationResourceAdoptions,
  companyResponsibilitySourceAdoptions,
  companyResponsibilitySourceCutovers,
  personnelActions,
  employeeStatusPeriodVersions,
  employeeLifecycleRevisions,
  personnelActionRequests,
  lifecycleOutbox,
  companyGradeAwardArchives,
  personnelAnnotations,
  accountEmployeeLinks,
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
  reviewCycles,
  reviewSheets,
  reviewSheetRevisions,
  auditLogs,
  auditBatchDecisions,
  auditEventEmployeeContexts,
  companyOrganizations,
  companyResourceHeads,
  companyResourceRevisions,
  companyCommandReceipts,
  companyWorkforceResourceBindings,
  companyEmployeeResourceAdoptions,
  companyBootstrapReceipts,
  companyProfileChangeReceipts,
  companyDefinitionResourceAdoptions,
  employees,
  systemWorkItems,
  systemWorkItemRevisions,
  systemWorkEvidence,
  systemAttachments,
  systemAttachmentPreservations,
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
  systemBatchJobs,
  systemJobs,
  systemOutboxMessages,
  systemInboxMessages,
  systemDeadLetters,
  systemOperationReceipts,
  systemAccounts,
  systemIdentityBindings,
  systemIdentityProfiles,
  systemPasswordCredentials,
  systemPasswordResetChallenges,
  systemAuthenticationAttempts,
  systemSessions,
  systemIdentityLoginTokens,
  systemCliLoginStates,
  systemCliLoginCodes,
  systemBrowserLoginCodes,
  systemTotpCredentials,
  systemTotpLoginChallenges,
  systemOidcAuthorizationCodes,
  systemOidcAccessTokens,
  systemAccountInvitations,
  systemBootstrapState,
  systemPasskeyEnrollments,
  systemPrincipals,
  systemMachineCredentials,
  systemStepUpGrants,
  systemConnectors,
  systemIntegrationExchanges,
  systemExternalAssertions,
  systemReconciliationRuns,
  systemReconciliationItems,
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
  systemDelegationProcedureScopes,
  systemDelegationNumbers,
  systemProcedureDefinitions,
  systemProcedureNumbers,
  systemProcedureDefinitionRevisions,
  systemProposalSeries,
  systemProposals,
  systemProposalNumbers,
  systemProposalCases,
  systemCases,
  systemDecisionTasks,
  systemDecisionTaskCandidates,
  systemDecisionTaskExclusions,
  systemDelegations,
  systemHumanAttestations,
  systemExecutionAuthorizations,
  ...systemRelations,
  ...companyRelations,
}
