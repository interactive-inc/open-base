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
} from "@open-base/core/database/schema/app/collection"
import {
  companyAuditAppendGuard,
  companyAuditEventAppends,
} from "@open-base/core/database/schema/company/audit/audit-appends"
import {
  offeringCatalogRevisions,
  priceListRevisions,
} from "@open-base/core/database/schema/catalog/offering"
import { counterpartyCatalogRevisions } from "@open-base/core/database/schema/external/counterparty"
import { bankAccountRevisions } from "@open-base/core/database/schema/external/bank-account"
import { creditLimitRevisions } from "@open-base/core/database/schema/external/credit-limit"
import { screeningRevisions } from "@open-base/core/database/schema/external/screening"
import {
  contactCatalogRevisions,
  contactRevisions,
} from "@open-base/core/database/schema/external/contact"
import {
  affiliationNoteRevisions,
  affiliationRevisions,
  affiliationRoleRevisions,
} from "@open-base/core/database/schema/external/affiliation"
import {
  organizationDepartmentRevisions,
  organizationNoteRevisions,
  organizationRelationRevisions,
  organizationRevisions,
} from "@open-base/core/database/schema/external/organization"
import {
  personNoteRevisions,
  personRevisions,
} from "@open-base/core/database/schema/external/person"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/talent/meeting"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development"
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
import { vehicleRevisions } from "@open-base/core/database/schema/asset/vehicle"
import {
  objectiveIndicatorRevisions,
  objectiveMeasurementRevisions,
  objectiveRevisions,
} from "@open-base/core/database/schema/goal/objective"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/talent/recognition"
import { orderCatalogRevisions, orderLines } from "@open-base/core/database/schema/commerce/order"
import {
  targetRevisions,
  targetSnapshotRevisions,
} from "@open-base/core/database/schema/commerce/target"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract"
import {
  purchaseCatalogRevisions,
  purchaseLines,
} from "@open-base/core/database/schema/commerce/purchase"
import { signatureRevisions } from "@open-base/core/database/schema/commerce/signature"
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
} from "@open-base/core/database/schema/commerce/inventory"
import {
  recruitmentApplicationRevisions,
  recruitmentErasures,
  recruitmentPostingRevisions,
} from "@open-base/core/database/schema/talent/recruitment"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax"
import {
  journalAccountRevisions,
  journalEntryRevisions,
  journalLines,
  journalPeriodRevisions,
  journalPostings,
} from "@open-base/core/database/schema/accounting/journal"
import { budgetRevisions } from "@open-base/core/database/schema/accounting/budget"
import {
  fixedAssetDepreciations,
  fixedAssetRevisions,
  fixedAssetRunRevisions,
} from "@open-base/core/database/schema/accounting/fixed-asset"
import {
  regulationAcknowledgments,
  regulationEvents,
  regulationRevisions,
} from "@open-base/core/database/schema/governance/regulation"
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
} from "@open-base/core/database/schema/support/feedback"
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
} from "@open-base/core/database/schema/compliance/privacy"
import {
  incidentEntries,
  incidentJudgmentRevisions,
  incidentReports,
  incidentRevisions,
} from "@open-base/core/database/schema/compliance/incident"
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
} from "@open-base/core/database/schema/compliance/whistleblowing"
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
} from "@open-base/core/database/schema/safety/driving"
import {
  invoiceAllocations,
  invoiceIssues,
  invoicePaymentRevisions,
  invoiceRevisions,
} from "@open-base/core/database/schema/accounting/invoice"
import { billingPlanRevisions } from "@open-base/core/database/schema/accounting/billing"
import { revenueScheduleRevisions } from "@open-base/core/database/schema/accounting/revenue"
import { laborRateRevisions } from "@open-base/core/database/schema/accounting/profitability"
import {
  cashAccountRevisions,
  cashBalanceRevisions,
  cashMovementRevisions,
} from "@open-base/core/database/schema/accounting/cash"
import { payrollResultRevisions } from "@open-base/core/database/schema/accounting/payroll"
import { paymentRequestRevisions } from "@open-base/core/database/schema/accounting/payment-request"
import {
  expenseReceipts,
  expenseLines,
  expenseRevisions,
} from "@open-base/core/database/schema/accounting/expense"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import {
  activityRecords,
  activityReferences,
} from "@open-base/core/database/schema/commerce/activity"
import {
  opportunityCatalogRevisions,
  opportunityStageRevisions,
  opportunityReportRevisions,
} from "@open-base/core/database/schema/commerce/opportunity"
import {
  campaignMembers,
  campaignRevisions,
} from "@open-base/core/database/schema/marketing/campaign"
import { leadRevisions } from "@open-base/core/database/schema/marketing/lead"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/work/project"
import { planPhaseRevisions, planReportRevisions } from "@open-base/core/database/schema/work/plan"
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
} from "@open-base/core/database/schema/talent/review"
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
} from "@open-base/core/database/schema/system/attachment"
import {
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
} from "@open-base/core/database/schema/system/audit/audit"
import { systemOperationControls } from "@open-base/core/database/schema/system/audit/operation-controls"
import {
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
  systemGroupRoleBindings,
} from "@open-base/core/database/schema/system/authorization/roles"
import { systemBatchJobs } from "@open-base/core/database/schema/system/delivery/batch-jobs"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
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
} from "@open-base/core/database/schema/system/identity/system-core"
import {
  systemAccountInvitations,
  systemBootstrapState,
} from "@open-base/core/database/schema/system/authorization/access-setup"
import { systemApplications } from "@open-base/core/database/schema/system/authorization/application"
import {
  systemPrincipals,
  systemMachineCredentials,
  systemStepUpGrants,
} from "@open-base/core/database/schema/system/identity/system-principal"
import { systemConnectors } from "@open-base/core/database/schema/system/integration/system-integration"
import {
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
} from "@open-base/core/database/schema/system/notification"
import { systemMcpEventSubscriptions } from "@open-base/core/database/schema/system/notification/mcp-events"
import { systemNotificationEmails } from "@open-base/core/database/schema/system/notification/email"
import {
  systemDelegationProcedureScopes,
  systemDelegationNumbers,
} from "@open-base/core/database/schema/system/workflow/system-procedure-delegation"
import {
  systemProcedureDefinitions,
  systemProcedureNumbers,
  systemProcedureDefinitionRevisions,
  systemProposalSeries,
  systemProposals,
  systemProposalNumbers,
  systemProposalCases,
} from "@open-base/core/database/schema/system/workflow/system-procedure"
import {
  systemCases,
  systemDecisionTasks,
  systemDecisionTaskCandidates,
  systemDecisionTaskExclusions,
  systemDelegations,
  systemHumanAttestations,
  systemExecutionAuthorizations,
} from "@open-base/core/database/schema/system/workflow/system-workflow"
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
