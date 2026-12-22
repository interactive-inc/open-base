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
} from "@open-base/core/database/schema/app/collection/collections"
import { companyWorkforceConnectionCompletions } from "@open-base/core/database/schema/company/workforce/connections"
import { companyCalendarDays } from "@open-base/core/database/schema/company/workforce/calendar"
import {
  companyAuditAppendGuard,
  companyAuditEventAppends,
} from "@open-base/core/database/schema/company/audit/audit-appends"
import { offeringCatalogRevisions } from "@open-base/core/database/schema/catalog/offering/offerings"
import { counterpartyCatalogRevisions } from "@open-base/core/database/schema/external/counterparty/counterparties"
import {
  contactCatalogRevisions,
  contactRevisions,
} from "@open-base/core/database/schema/external/contact/contacts"
import {
  affiliationNoteRevisions,
  affiliationRevisions,
  affiliationRoleRevisions,
} from "@open-base/core/database/schema/external/affiliation/affiliations"
import {
  organizationDepartmentRevisions,
  organizationNoteRevisions,
  organizationRevisions,
} from "@open-base/core/database/schema/external/organization/organizations"
import {
  personNoteRevisions,
  personRevisions,
} from "@open-base/core/database/schema/external/person/people"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/talent/meeting/meetings"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development/development"
import { documentCatalogRevisions } from "@open-base/core/database/schema/knowledge/document/documents"
import {
  announcementAcknowledgments,
  announcementReminders,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement/announcements"
import { leaveCatalogRevisions } from "@open-base/core/database/schema/attendance/leave/leave"
import { scheduleCatalogRevisions } from "@open-base/core/database/schema/attendance/schedule/schedules"
import { shiftCatalogRevisions } from "@open-base/core/database/schema/attendance/shift/shifts"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment/equipment"
import { bookingCatalogRevisions } from "@open-base/core/database/schema/asset/booking/bookings"
import {
  licenseAssignmentRevisions,
  licenseRevisions,
} from "@open-base/core/database/schema/asset/license/licenses"
import { vehicleRevisions } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import {
  objectiveIndicatorRevisions,
  objectiveMeasurementRevisions,
  objectiveRevisions,
} from "@open-base/core/database/schema/goal/objective/objectives"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/talent/recognition/recognition"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order/orders"
import {
  targetProbabilityRevisions,
  targetRevisions,
  targetSnapshotRevisions,
} from "@open-base/core/database/schema/commerce/target/targets"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract/contracts"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/commerce/purchase/purchases"
import {
  inventoryEntries,
  inventoryItemRevisions,
  inventoryLocationRevisions,
  inventoryMovements,
  inventoryStocktakeRevisions,
} from "@open-base/core/database/schema/commerce/inventory/inventory"
import {
  recruitmentApplicationRevisions,
  recruitmentErasures,
  recruitmentPostingRevisions,
} from "@open-base/core/database/schema/talent/recruitment/recruitments"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax/taxes"
import {
  journalAccountRevisions,
  journalEntryRevisions,
  journalLines,
  journalPeriodRevisions,
  journalPostings,
} from "@open-base/core/database/schema/accounting/journal/journals"
import { budgetRevisions } from "@open-base/core/database/schema/accounting/budget/budgets"
import {
  fixedAssetDepreciations,
  fixedAssetRevisions,
  fixedAssetRunRevisions,
} from "@open-base/core/database/schema/accounting/fixed-asset/fixed-assets"
import {
  regulationAcknowledgments,
  regulationEvents,
  regulationRevisions,
} from "@open-base/core/database/schema/governance/regulation/regulations"
import {
  shareholderClassRevisions,
  shareholderInspectionRevisions,
  shareholderLinkRevisions,
  shareholderMovements,
  shareholderRevisions,
} from "@open-base/core/database/schema/governance/shareholder/shareholders"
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
} from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  inquiryEntries,
  inquiryErasures,
  inquiryHarassmentRevisions,
  inquiryLinkRevisions,
  inquiryRevisions,
} from "@open-base/core/database/schema/support/inquiry/inquiries"
import {
  privacyNoticeRevisions,
  privacyProvisionRevisions,
  privacyRequestActions,
  privacyRequestRevisions,
  privacyRequestVerifications,
} from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  incidentEntries,
  incidentJudgmentRevisions,
  incidentReports,
  incidentRevisions,
} from "@open-base/core/database/schema/compliance/incident/incidents"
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
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import {
  healthAccessEvents,
  healthDesignationRevisions,
  healthErasures,
  healthRecordRevisions,
} from "@open-base/core/database/schema/safety/health/health"
import {
  committeeMeetingRevisions,
  committeeRevisions,
} from "@open-base/core/database/schema/safety/committee/committees"
import {
  accidentReportRevisions,
  accidentRevisions,
} from "@open-base/core/database/schema/safety/accident/accidents"
import {
  drivingAlcoholCheckRevisions,
  drivingDetectorMaintenanceRevisions,
  drivingDetectorRevisions,
  drivingLogRevisions,
  drivingManagerRevisions,
} from "@open-base/core/database/schema/safety/driving/driving"
import {
  invoiceAllocations,
  invoiceIssues,
  invoicePaymentRevisions,
  invoiceRevisions,
} from "@open-base/core/database/schema/accounting/invoice/invoices"
import {
  expenseReceipts,
  expenseRevisions,
} from "@open-base/core/database/schema/accounting/expense/expenses"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity/activities"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import {
  projectRecords,
  projectRevisions,
} from "@open-base/core/database/schema/work/project/projects"
import {
  planPhaseRevisions,
  planReportRevisions,
} from "@open-base/core/database/schema/work/plan/plans"
import {
  routineDefinitions,
  routineRuns,
} from "@open-base/core/database/schema/work/routine/routines"
import { employmentPeriodVersions } from "@open-base/core/database/schema/company/employment/employment-periods"
import {
  employments,
  employmentAttributes,
} from "@open-base/core/database/schema/company/employment/employment"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  organizationChangeOperations,
  organizationUnits,
  organizationUnitPeriodVersions,
  organizationAssignmentPeriodVersions,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import {
  companyOrganizationResourceBindings,
  companyOrganizationResourceAdoptions,
  companyResponsibilitySourceAdoptions,
  companyResponsibilitySourceCutovers,
} from "@open-base/core/database/schema/company/organization/resources"
import {
  personnelActions,
  employeeStatusPeriodVersions,
  employeeLifecycleRevisions,
} from "@open-base/core/database/schema/company/employment/employee-lifecycle"
import {
  personnelActionRequests,
  lifecycleOutbox,
} from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { companyGradeAwardArchives } from "@open-base/core/database/schema/company/personnel/grade-awards"
import { personnelAnnotations } from "@open-base/core/database/schema/company/personnel/personnel-annotation"
import { accountEmployeeLinks } from "@open-base/core/database/schema/company/profile/account-employee-links"
import {
  companyAccountProfiles,
  companyExternalIdentityImports,
  companyExternalIdentitySources,
} from "@open-base/core/database/schema/company/profile/profiles"
import {
  reviewCycles,
  reviewSheets,
  reviewSheetRevisions,
} from "@open-base/core/database/schema/talent/review/review"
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
} from "@open-base/core/database/schema/company/revision/journal"
import {
  companyWorkforceResourceBindings,
  companyEmployeeResourceAdoptions,
  companyDefinitionResourceAdoptions,
} from "@open-base/core/database/schema/company/workforce/resource-bindings"
import {
  companyBootstrapReceipts,
  companyProfileChangeReceipts,
} from "@open-base/core/database/schema/company/organization/receipts"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { tasks, taskRevisions, taskEvidence } from "@open-base/core/database/schema/work/task/tasks"
import {
  systemAttachments,
  systemAttachmentPreservations,
  systemAttachmentScans,
} from "@open-base/core/database/schema/system/attachment/system-attachment"
import {
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
} from "@open-base/core/database/schema/system/audit/audit"
import { systemOperationControls } from "@open-base/core/database/schema/system/audit/operation-controls"
import {
  systemIamRoles,
  systemIamRolePermissions,
  systemRoleBindings,
} from "@open-base/core/database/schema/system/authorization/roles"
import { systemBatchJobs } from "@open-base/core/database/schema/system/delivery/batch-jobs"
import {
  systemJobs,
  systemOutboxMessages,
  systemInboxMessages,
  systemDeadLetters,
} from "@open-base/core/database/schema/system/delivery/system-delivery"
import { systemOperationReceipts } from "@open-base/core/database/schema/system/delivery/system-operation-receipt"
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
} from "@open-base/core/database/schema/system/identity/system-core"
import {
  systemAccountInvitations,
  systemBootstrapState,
} from "@open-base/core/database/schema/system/authorization/access-setup"
import {
  systemPrincipals,
  systemMachineCredentials,
  systemStepUpGrants,
} from "@open-base/core/database/schema/system/identity/system-principal"
import {
  systemConnectors,
  systemIntegrationExchanges,
  systemExternalAssertions,
  systemReconciliationRuns,
  systemReconciliationItems,
} from "@open-base/core/database/schema/system/integration/system-integration"
import {
  systemNotificationMessages,
  systemNotificationResourceScopes,
  systemNotificationDeliveries,
} from "@open-base/core/database/schema/system/notification/notifications"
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
  companyWorkforceConnectionCompletions,
  companyCalendarDays,
  companyAuditAppendGuard,
  companyAuditEventAppends,
  offeringCatalogRevisions,
  counterpartyCatalogRevisions,
  contactCatalogRevisions,
  contactRevisions,
  affiliationRevisions,
  affiliationRoleRevisions,
  affiliationNoteRevisions,
  organizationRevisions,
  organizationDepartmentRevisions,
  organizationNoteRevisions,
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
  leaveCatalogRevisions,
  scheduleCatalogRevisions,
  shiftCatalogRevisions,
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
  targetRevisions,
  targetProbabilityRevisions,
  targetSnapshotRevisions,
  contractCatalogRevisions,
  purchaseCatalogRevisions,
  inventoryLocationRevisions,
  inventoryItemRevisions,
  inventoryMovements,
  inventoryStocktakeRevisions,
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
  expenseRevisions,
  expenseReceipts,
  quotationCatalogRevisions,
  activityCatalogRevisions,
  opportunityCatalogRevisions,
  projectRecords,
  projectRevisions,
  planPhaseRevisions,
  planReportRevisions,
  routineDefinitions,
  routineRuns,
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
  tasks,
  taskRevisions,
  taskEvidence,
  systemAttachments,
  systemAttachmentPreservations,
  systemAttachmentScans,
  systemAuditEvents,
  systemAuditDisclosurePolicyRevisions,
  systemOperationControls,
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
