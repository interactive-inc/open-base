import {
  collectionEvents,
  collectionAuditQueue,
  collectionAuditVerification,
  collectionHistoryExceptions,
  collectionExceptionActions,
  collectionAuditReceipts,
  collectionAgentGrants,
  collectionAgentRevocations,
  collectionMigrationRows,
  collectionVersions,
  collectionPublications,
  collectionFields,
  collectionRecords,
  collectionValues,
  collectionRecordLinks,
  collectionEmployeeLinks,
} from "@open-base/core/database/schema/collection/collection"
import {
  companyAuditAppendGuard,
  companyAuditEventAppends,
} from "@open-base/core/database/schema/company/audit/audit-appends"
import {
  offeringCatalogRevisions,
  priceListRevisions,
} from "@open-base/core/database/schema/catalog/offering"
import { counterpartyCatalogRevisions } from "@open-base/core/database/schema/party/counterparty"
import { bankAccountRevisions } from "@open-base/core/database/schema/party/bank-account"
import { creditLimitRevisions } from "@open-base/core/database/schema/party/credit-limit"
import { screeningRevisions } from "@open-base/core/database/schema/party/screening"
import {
  contactCatalogRevisions,
  contactRevisions,
} from "@open-base/core/database/schema/party/contact"
import {
  affiliationNoteRevisions,
  affiliationRevisions,
  affiliationRoleRevisions,
} from "@open-base/core/database/schema/party/affiliation"
import {
  organizationDepartmentRevisions,
  organizationNoteRevisions,
  organizationRelationRevisions,
  organizationRevisions,
} from "@open-base/core/database/schema/party/organization"
import { personNoteRevisions, personRevisions } from "@open-base/core/database/schema/party/person"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/people/survey/responses"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/people/survey/surveys"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/people/meeting"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/people/development"
import { documentCatalogRevisions } from "@open-base/core/database/schema/knowledge/document"
import {
  announcementAcknowledgments,
  announcementReminders,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement"
import { fileLinks, fileRevisions } from "@open-base/core/database/schema/knowledge/file"
import {
  leaveCatalogRevisions,
  leaveGrantRevisions,
} from "@open-base/core/database/schema/attendance/leave"
import { scheduleCatalogRevisions } from "@open-base/core/database/schema/attendance/schedule"
import {
  shiftCatalogRevisions,
  workingTimeNoticeRevisions,
} from "@open-base/core/database/schema/attendance/shift"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment"
import { bookingCatalogRevisions } from "@open-base/core/database/schema/asset/booking"
import {
  licenseAssignmentRevisions,
  licenseRevisions,
} from "@open-base/core/database/schema/asset/license"
import { vehicleRevisions } from "@open-base/core/database/schema/fleet/vehicle"
import {
  objectiveIndicatorRevisions,
  objectiveMeasurementRevisions,
  objectiveRevisions,
} from "@open-base/core/database/schema/goal/objective"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/people/recognition"
import { orderCatalogRevisions, orderLines } from "@open-base/core/database/schema/sales/order"
import {
  targetRevisions,
  targetSnapshotRevisions,
} from "@open-base/core/database/schema/sales/target"
import { contractCatalogRevisions } from "@open-base/core/database/schema/contract/contract"
import {
  purchaseCatalogRevisions,
  purchaseLines,
} from "@open-base/core/database/schema/procurement/purchase"
import { signatureRevisions } from "@open-base/core/database/schema/contract/signature"
import {
  inventoryDispatchRevisions,
  inventoryTracedEntries,
  inventoryReservations,
  inventoryStockBalances,
  inventoryEntries,
  inventoryItemRevisions,
  inventoryLocationRevisions,
  inventoryMovements,
  inventoryStocktakeRevisions,
} from "@open-base/core/database/schema/inventory/inventory"
import {
  recruitmentApplicationRevisions,
  recruitmentErasures,
  recruitmentPostingRevisions,
} from "@open-base/core/database/schema/recruitment/recruitment"
import { taxProfileRevisions } from "@open-base/core/database/schema/tax/tax"
import {
  journalAccountRevisions,
  journalEntryRevisions,
  journalLines,
  journalPeriodRevisions,
  journalPostings,
} from "@open-base/core/database/schema/ledger/journal"
import { budgetRevisions } from "@open-base/core/database/schema/ledger/budget"
import {
  fixedAssetDepreciations,
  fixedAssetRevisions,
  fixedAssetRunRevisions,
} from "@open-base/core/database/schema/ledger/fixed-asset"
import {
  regulationAcknowledgments,
  regulationEvents,
  regulationRevisions,
} from "@open-base/core/database/schema/regulation/regulation"
import {
  shareholderClassRevisions,
  shareholderInspectionRevisions,
  shareholderLinkRevisions,
  shareholderMovements,
  shareholderRevisions,
} from "@open-base/core/database/schema/governance/shareholder"
import {
  resolutionArticleRevisions,
  resolutionInspectionRevisions,
  resolutionItemRevisions,
  resolutionLegacyRevisions,
  resolutionMeetingRevisions,
  resolutionMinutesRevisions,
  resolutionMinutesSignatures,
  resolutionWrittenConsents,
  resolutionWrittenRevisions,
} from "@open-base/core/database/schema/governance/resolution"
import {
  feedbackLabelRevisions,
  feedbackReplies,
  feedbackRevisions,
} from "@open-base/core/database/schema/feedback/feedback"
import {
  inquiryEntries,
  inquiryErasures,
  inquiryHarassmentRevisions,
  inquiryLinkRevisions,
  inquiryRevisions,
} from "@open-base/core/database/schema/support/inquiry"
import {
  privacyNoticeRevisions,
  privacyProvisionRevisions,
  privacyRequestActions,
  privacyRequestRevisions,
  privacyRequestVerifications,
} from "@open-base/core/database/schema/privacy/privacy"
import {
  incidentEntries,
  incidentJudgmentRevisions,
  incidentReports,
  incidentRevisions,
} from "@open-base/core/database/schema/incident/incident"
import {
  whistleblowingAccessEvents,
  whistleblowingDesignationRevisions,
  whistleblowingEntries,
  whistleblowingExclusionRevisions,
  whistleblowingFollowUpFailures,
  whistleblowingNoticeRevisions,
  whistleblowingReportRevisions,
  whistleblowingReporterMessages,
  whistleblowingReports,
  whistleblowingRequestKeys,
} from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import {
  healthAccessEvents,
  healthDesignationRevisions,
  healthErasures,
  healthRecordRevisions,
} from "@open-base/core/database/schema/safety/health"
import {
  committeeMeetingRevisions,
  committeeRevisions,
} from "@open-base/core/database/schema/safety/committee"
import {
  accidentReportRevisions,
  accidentRevisions,
} from "@open-base/core/database/schema/safety/accident"
import {
  drivingAlcoholCheckRevisions,
  drivingDetectorMaintenanceRevisions,
  drivingDetectorRevisions,
  drivingLogRevisions,
  drivingManagerRevisions,
} from "@open-base/core/database/schema/fleet/driving"
import {
  invoiceAllocations,
  invoiceIssues,
  invoicePaymentRevisions,
  invoiceRevisions,
} from "@open-base/core/database/schema/billing/invoice"
import { billingPlanRevisions } from "@open-base/core/database/schema/billing/billing"
import { revenueScheduleRevisions } from "@open-base/core/database/schema/billing/revenue"
import { laborRateRevisions } from "@open-base/core/database/schema/profitability/profitability"
import {
  cashAccountRevisions,
  cashBalanceRevisions,
  cashMovementRevisions,
} from "@open-base/core/database/schema/cash/cash"
import { payrollResultRevisions } from "@open-base/core/database/schema/payroll/payroll"
import { paymentRequestRevisions } from "@open-base/core/database/schema/procurement/payment-request"
import {
  expenseReceipts,
  expenseLines,
  expenseRevisions,
} from "@open-base/core/database/schema/expense/expense"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/sales/quotation"
import { activityRecords, activityReferences } from "@open-base/core/database/schema/sales/activity"
import {
  opportunityCatalogRevisions,
  opportunityStageRevisions,
  opportunityReportRevisions,
} from "@open-base/core/database/schema/sales/opportunity"
import { campaignMembers, campaignRevisions } from "@open-base/core/database/schema/sales/campaign"
import { leadRevisions } from "@open-base/core/database/schema/sales/lead"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/delivery/project"
import {
  planPhaseRevisions,
  planReportRevisions,
} from "@open-base/core/database/schema/delivery/plan"
import { routineDefinitions, routineRuns } from "@open-base/core/database/schema/work/routine"
import { companyCalendarRevisions } from "@open-base/core/database/schema/company/calendar"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  personnelActions,
  employeeLifecycleRevisions,
} from "@open-base/core/database/schema/company/employment/employee-lifecycle"
import {
  personnelActionRequests,
  lifecycleOutbox,
} from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { personnelAnnotations } from "@open-base/core/database/schema/company/personnel/personnel-annotation"
import {
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
} from "@open-base/core/database/schema/company/profile/profiles"
import {
  reviewCycles,
  reviewSheets,
  reviewSheetRevisions,
} from "@open-base/core/database/schema/review/review"
import {
  auditLogs,
  auditBatchDecisions,
  auditEventEmployeeContexts,
} from "@open-base/core/database/schema/company/audit/audit"
import {
  companyOrganizations,
  companyResourceHeads,
  companyResourceRevisions,
  companyCommandReceipts,
} from "@open-base/core/database/schema/company/revision"
import { companyUnitMembers } from "@open-base/core/database/schema/company/organization/unit-members"
import {
  companyAssignments,
  companyExternalAccounts,
  companyReportingLines,
  companyUnits,
  employees,
} from "@open-base/core/database/schema/company/revision/today"
import {
  companyBootstrapReceipts,
  companyOrganizationChangeReceipts,
  companyProfileChangeReceipts,
} from "@open-base/core/database/schema/company/organization/receipts"
import {
  tasks,
  taskRevisions,
  taskEvidence,
  taskMcpEvents,
} from "@open-base/core/database/schema/work/task"
import {
  systemAttachments,
  systemAttachmentPreservations,
} from "@open-base/core/database/schema/attachment/attachment"
import {
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
} from "@open-base/core/database/schema/audit/audit/audit"
import { systemOperationControls } from "@open-base/core/database/schema/audit/audit/operation-controls"
import {
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
  systemGroupRoleBindings,
} from "@open-base/core/database/schema/access/authorization/roles"
import { systemBatchJobs } from "@open-base/core/database/schema/messaging/delivery/batch-jobs"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"
import {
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
} from "@open-base/core/database/schema/access/identity/system-core"
import {
  systemAccountInvitations,
  systemBootstrapState,
} from "@open-base/core/database/schema/access/authorization/access-setup"
import { systemApplications } from "@open-base/core/database/schema/access/authorization/application"
import {
  systemPrincipals,
  systemMachineCredentials,
  systemStepUpGrants,
} from "@open-base/core/database/schema/access/identity/system-principal"
import { systemConnectors } from "@open-base/core/database/schema/access/integration/system-integration"
import {
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
} from "@open-base/core/database/schema/messaging/notification"
import { systemMcpEventSubscriptions } from "@open-base/core/database/schema/messaging/notification/mcp-events"
import { systemNotificationEmails } from "@open-base/core/database/schema/messaging/notification/email"
import {
  systemDelegationProcedureScopes,
  systemDelegationNumbers,
} from "@open-base/core/database/schema/approval/workflow/system-procedure-delegation"
import {
  systemProcedureDefinitions,
  systemProcedureNumbers,
  systemProcedureDefinitionRevisions,
  systemProposalSeries,
  systemProposals,
  systemProposalNumbers,
  systemProposalCases,
} from "@open-base/core/database/schema/approval/workflow/system-procedure"
import {
  systemCases,
  systemDecisionTasks,
  systemDecisionTaskCandidates,
  systemDecisionTaskExclusions,
  systemDelegations,
  systemHumanAttestations,
  systemExecutionAuthorizations,
} from "@open-base/core/database/schema/approval/workflow/system-workflow"
import * as systemRelations from "@open-base/core/database/relations/system"
import * as companyRelations from "@open-base/core/database/relations/company"

export const schema = {
  collectionEvents,
  collectionAuditQueue,
  collectionAuditVerification,
  collectionHistoryExceptions,
  collectionExceptionActions,
  collectionAuditReceipts,
  collectionAgentGrants,
  collectionAgentRevocations,
  collectionMigrationRows,
  collectionVersions,
  collectionPublications,
  collectionFields,
  collectionRecords,
  collectionValues,
  collectionRecordLinks,
  collectionEmployeeLinks,
  companyAuditAppendGuard,
  companyAuditEventAppends,
  offeringCatalogRevisions,
  priceListRevisions,
  counterpartyCatalogRevisions,
  bankAccountRevisions,
  creditLimitRevisions,
  screeningRevisions,
  contactCatalogRevisions,
  contactRevisions,
  affiliationRevisions,
  affiliationRoleRevisions,
  affiliationNoteRevisions,
  organizationRevisions,
  organizationDepartmentRevisions,
  organizationNoteRevisions,
  organizationRelationRevisions,
  personRevisions,
  personNoteRevisions,
  surveyResponseCatalogRevisions,
  surveyCatalogRevisions,
  meetingCatalogRevisions,
  developmentCatalogRevisions,
  documentCatalogRevisions,
  announcementRevisions,
  announcementAcknowledgments,
  announcementReminders,
  fileRevisions,
  fileLinks,
  leaveCatalogRevisions,
  leaveGrantRevisions,
  scheduleCatalogRevisions,
  shiftCatalogRevisions,
  workingTimeNoticeRevisions,
  equipmentCatalogRevisions,
  bookingCatalogRevisions,
  licenseRevisions,
  licenseAssignmentRevisions,
  vehicleRevisions,
  objectiveRevisions,
  objectiveIndicatorRevisions,
  objectiveMeasurementRevisions,
  recognitionCatalogRevisions,
  orderCatalogRevisions,
  orderLines,
  targetRevisions,
  targetSnapshotRevisions,
  contractCatalogRevisions,
  purchaseCatalogRevisions,
  purchaseLines,
  signatureRevisions,
  inventoryLocationRevisions,
  inventoryItemRevisions,
  inventoryMovements,
  inventoryStocktakeRevisions,
  inventoryDispatchRevisions,
  inventoryTracedEntries,
  inventoryReservations,
  inventoryStockBalances,
  inventoryEntries,
  recruitmentPostingRevisions,
  recruitmentApplicationRevisions,
  recruitmentErasures,
  taxProfileRevisions,
  journalAccountRevisions,
  journalEntryRevisions,
  journalPeriodRevisions,
  journalPostings,
  journalLines,
  budgetRevisions,
  fixedAssetRevisions,
  fixedAssetRunRevisions,
  fixedAssetDepreciations,
  regulationRevisions,
  regulationEvents,
  regulationAcknowledgments,
  shareholderClassRevisions,
  shareholderRevisions,
  shareholderLinkRevisions,
  shareholderMovements,
  shareholderInspectionRevisions,
  resolutionMeetingRevisions,
  resolutionItemRevisions,
  resolutionMinutesRevisions,
  resolutionMinutesSignatures,
  resolutionArticleRevisions,
  resolutionWrittenRevisions,
  resolutionWrittenConsents,
  resolutionInspectionRevisions,
  resolutionLegacyRevisions,
  feedbackRevisions,
  feedbackReplies,
  feedbackLabelRevisions,
  inquiryRevisions,
  inquiryEntries,
  inquiryLinkRevisions,
  inquiryHarassmentRevisions,
  inquiryErasures,
  privacyRequestRevisions,
  privacyRequestVerifications,
  privacyRequestActions,
  privacyProvisionRevisions,
  privacyNoticeRevisions,
  incidentRevisions,
  incidentEntries,
  incidentJudgmentRevisions,
  incidentReports,
  whistleblowingReports,
  whistleblowingRequestKeys,
  whistleblowingReporterMessages,
  whistleblowingReportRevisions,
  whistleblowingEntries,
  whistleblowingDesignationRevisions,
  whistleblowingNoticeRevisions,
  whistleblowingExclusionRevisions,
  whistleblowingAccessEvents,
  whistleblowingFollowUpFailures,
  healthDesignationRevisions,
  healthRecordRevisions,
  healthAccessEvents,
  healthErasures,
  committeeRevisions,
  committeeMeetingRevisions,
  accidentRevisions,
  accidentReportRevisions,
  drivingManagerRevisions,
  drivingDetectorRevisions,
  drivingDetectorMaintenanceRevisions,
  drivingAlcoholCheckRevisions,
  drivingLogRevisions,
  invoiceRevisions,
  invoiceIssues,
  invoicePaymentRevisions,
  invoiceAllocations,
  billingPlanRevisions,
  revenueScheduleRevisions,
  paymentRequestRevisions,
  laborRateRevisions,
  payrollResultRevisions,
  cashAccountRevisions,
  cashBalanceRevisions,
  cashMovementRevisions,
  expenseRevisions,
  expenseReceipts,
  expenseLines,
  quotationCatalogRevisions,
  activityRecords,
  activityReferences,
  opportunityCatalogRevisions,
  opportunityStageRevisions,
  opportunityReportRevisions,
  campaignRevisions,
  campaignMembers,
  leadRevisions,
  projectRecords,
  projectRevisions,
  planPhaseRevisions,
  planReportRevisions,
  routineDefinitions,
  routineRuns,
  organizationLifecycleState,
  personnelActions,
  employeeLifecycleRevisions,
  personnelActionRequests,
  lifecycleOutbox,
  personnelAnnotations,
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
  companyBootstrapReceipts,
  companyOrganizationChangeReceipts,
  companyProfileChangeReceipts,
  employees,
  companyUnits,
  companyUnitMembers,
  companyAssignments,
  companyReportingLines,
  companyExternalAccounts,
  companyCalendarRevisions,
  tasks,
  taskRevisions,
  taskEvidence,
  systemAttachments,
  systemAttachmentPreservations,
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
  systemOperationControls,
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
  systemGroupRoleBindings,
  systemBatchJobs,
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
  systemApplications,
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
  systemNotificationEmails,
  systemMcpEventSubscriptions,
  taskMcpEvents,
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
