import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/domain/catalogs/review-permission.catalog"
import { COLLECTION_PERMISSION_KEYS } from "@open-base/core/app/collection/domain/catalogs/collection-permission.catalog"
import { ROUTINE_PERMISSION_KEYS } from "@open-base/core/work/routine/domain/catalogs/routine-permission.catalog"
import { PROJECT_PERMISSION_KEYS } from "@open-base/core/work/project/domain/catalogs/project-permission.catalog"
import { PLAN_PERMISSION_KEYS } from "@open-base/core/work/plan/domain/catalogs/plan-permission.catalog"
import { COUNTERPARTY_PERMISSION_KEYS } from "@open-base/core/external/counterparty/domain/catalogs/counterparty-permission.catalog"
import { CONTACT_PERMISSION_KEYS } from "@open-base/core/external/contact/domain/catalogs/contact-permission.catalog"
import { ORGANIZATION_PERMISSION_KEYS } from "@open-base/core/external/organization/domain/catalogs/organization-permission.catalog"
import { AFFILIATION_PERMISSION_KEYS } from "@open-base/core/external/affiliation/domain/catalogs/affiliation-permission.catalog"
import { PERSON_PERMISSION_KEYS } from "@open-base/core/external/person/domain/catalogs/person-permission.catalog"
import { SURVEY_RESPONSE_PERMISSION_KEYS } from "@open-base/core/talent/survey/domain/catalogs/survey-response-permission.catalog"
import { SURVEY_PERMISSION_KEYS } from "@open-base/core/talent/survey/domain/catalogs/survey-permission.catalog"
import { MEETING_PERMISSION_KEYS } from "@open-base/core/talent/meeting/domain/catalogs/meeting-permission.catalog"
import { DEVELOPMENT_PERMISSION_KEYS } from "@open-base/core/talent/development/domain/catalogs/development-permission.catalog"
import { DOCUMENT_PERMISSION_KEYS } from "@open-base/core/knowledge/document/domain/catalogs/document-permission.catalog"
import { ANNOUNCEMENT_PERMISSION_KEYS } from "@open-base/core/knowledge/announcement/domain/catalogs/announcement-permission.catalog"
import { LEAVE_PERMISSION_KEYS } from "@open-base/core/attendance/leave/domain/catalogs/leave-permission.catalog"
import { SCHEDULE_PERMISSION_KEYS } from "@open-base/core/attendance/schedule/domain/catalogs/schedule-permission.catalog"
import { SHIFT_PERMISSION_KEYS } from "@open-base/core/attendance/shift/domain/catalogs/shift-permission.catalog"
import { EQUIPMENT_PERMISSION_KEYS } from "@open-base/core/asset/equipment/domain/catalogs/equipment-permission.catalog"
import { BOOKING_PERMISSION_KEYS } from "@open-base/core/asset/booking/domain/catalogs/booking-permission.catalog"
import { LICENSE_PERMISSION_KEYS } from "@open-base/core/asset/license/domain/catalogs/license-permission.catalog"
import { OBJECTIVE_PERMISSION_KEYS } from "@open-base/core/goal/objective/domain/catalogs/objective-permission.catalog"
import { RECOGNITION_PERMISSION_KEYS } from "@open-base/core/talent/recognition/domain/catalogs/recognition-permission.catalog"
import { RECRUITMENT_PERMISSION_KEYS } from "@open-base/core/talent/recruitment/domain/catalogs/recruitment-permission.catalog"
import { ORDER_PERMISSION_KEYS } from "@open-base/core/commerce/order/domain/catalogs/order-permission.catalog"
import { TARGET_PERMISSION_KEYS } from "@open-base/core/commerce/target/domain/catalogs/target-permission.catalog"
import { CONTRACT_PERMISSION_KEYS } from "@open-base/core/commerce/contract/domain/catalogs/contract-permission.catalog"
import { PURCHASE_PERMISSION_KEYS } from "@open-base/core/commerce/purchase/domain/catalogs/purchase-permission.catalog"
import { TAX_PERMISSION_KEYS } from "@open-base/core/accounting/tax/domain/catalogs/tax-permission.catalog"
import { JOURNAL_PERMISSION_KEYS } from "@open-base/core/accounting/journal/domain/catalogs/journal-permission.catalog"
import { BUDGET_PERMISSION_KEYS } from "@open-base/core/accounting/budget/domain/catalogs/budget-permission.catalog"
import { FIXED_ASSET_PERMISSION_KEYS } from "@open-base/core/accounting/fixed-asset/domain/catalogs/fixed-asset-permission.catalog"
import { REGULATION_PERMISSION_KEYS } from "@open-base/core/governance/regulation/domain/catalogs/regulation-permission.catalog"
import { SHAREHOLDER_PERMISSION_KEYS } from "@open-base/core/governance/shareholder/domain/catalogs/shareholder-permission.catalog"
import { RESOLUTION_PERMISSION_KEYS } from "@open-base/core/governance/resolution/domain/catalogs/resolution-permission.catalog"
import { INQUIRY_PERMISSION_KEYS } from "@open-base/core/support/inquiry/domain/catalogs/inquiry-permission.catalog"
import { PRIVACY_PERMISSION_KEYS } from "@open-base/core/compliance/privacy/domain/catalogs/privacy-permission.catalog"
import { INCIDENT_PERMISSION_KEYS } from "@open-base/core/compliance/incident/domain/catalogs/incident-permission.catalog"
import { WHISTLEBLOWING_PERMISSION_KEYS } from "@open-base/core/compliance/whistleblowing/domain/catalogs/whistleblowing-permission.catalog"
import { INVOICE_PERMISSION_KEYS } from "@open-base/core/accounting/invoice/domain/catalogs/invoice-permission.catalog"
import { EXPENSE_PERMISSION_KEYS } from "@open-base/core/accounting/expense/domain/catalogs/expense-permission.catalog"
import { QUOTATION_PERMISSION_KEYS } from "@open-base/core/commerce/quotation/domain/catalogs/quotation-permission.catalog"
import { ACTIVITY_PERMISSION_KEYS } from "@open-base/core/commerce/activity/domain/catalogs/activity-permission.catalog"
import { OPPORTUNITY_PERMISSION_KEYS } from "@open-base/core/commerce/opportunity/domain/catalogs/opportunity-permission.catalog"
import { OFFERING_PERMISSION_KEYS } from "@open-base/core/catalog/offering/domain/catalogs/offering-permission.catalog"
import { API_COMPOSITION_PERMISSION_KEYS } from "@/api/http/permissions/api-composition-permission-key.catalog"
import { SYSTEM_FEATURE_PERMISSION_KEYS } from "@open-base/core/system/authorization/domain/catalogs/iam/system-feature-permission-key.catalog"
import { SYSTEM_PERMISSION_KEYS } from "@open-base/core/system/authorization/domain/catalogs/iam/system-permission-key.catalog"
import { z } from "zod"

/** 各bounded contextが所有する権限語彙を、APIとDB投影のために合成する。 */
export const PERMISSION_KEYS = [
  ...SYSTEM_PERMISSION_KEYS,
  ...SYSTEM_FEATURE_PERMISSION_KEYS,
  ...API_COMPOSITION_PERMISSION_KEYS,
  ...REVIEW_PERMISSION_KEYS,
  ...COLLECTION_PERMISSION_KEYS,
  ...ROUTINE_PERMISSION_KEYS,
  ...PROJECT_PERMISSION_KEYS,
  ...PLAN_PERMISSION_KEYS,
  ...COUNTERPARTY_PERMISSION_KEYS,
  ...CONTACT_PERMISSION_KEYS,
  ...ORGANIZATION_PERMISSION_KEYS,
  ...PERSON_PERMISSION_KEYS,
  ...AFFILIATION_PERMISSION_KEYS,
  ...SURVEY_RESPONSE_PERMISSION_KEYS,
  ...SURVEY_PERMISSION_KEYS,
  ...MEETING_PERMISSION_KEYS,
  ...DEVELOPMENT_PERMISSION_KEYS,
  ...DOCUMENT_PERMISSION_KEYS,
  ...ANNOUNCEMENT_PERMISSION_KEYS,
  ...LEAVE_PERMISSION_KEYS,
  ...SCHEDULE_PERMISSION_KEYS,
  ...SHIFT_PERMISSION_KEYS,
  ...EQUIPMENT_PERMISSION_KEYS,
  ...BOOKING_PERMISSION_KEYS,
  ...LICENSE_PERMISSION_KEYS,
  ...OBJECTIVE_PERMISSION_KEYS,
  ...RECOGNITION_PERMISSION_KEYS,
  ...RECRUITMENT_PERMISSION_KEYS,
  ...ORDER_PERMISSION_KEYS,
  ...TARGET_PERMISSION_KEYS,
  ...CONTRACT_PERMISSION_KEYS,
  ...PURCHASE_PERMISSION_KEYS,
  ...TAX_PERMISSION_KEYS,
  ...JOURNAL_PERMISSION_KEYS,
  ...BUDGET_PERMISSION_KEYS,
  ...FIXED_ASSET_PERMISSION_KEYS,
  ...REGULATION_PERMISSION_KEYS,
  ...SHAREHOLDER_PERMISSION_KEYS,
  ...RESOLUTION_PERMISSION_KEYS,
  ...INQUIRY_PERMISSION_KEYS,
  ...PRIVACY_PERMISSION_KEYS,
  ...INCIDENT_PERMISSION_KEYS,
  ...WHISTLEBLOWING_PERMISSION_KEYS,
  ...INVOICE_PERMISSION_KEYS,
  ...EXPENSE_PERMISSION_KEYS,
  ...QUOTATION_PERMISSION_KEYS,
  ...ACTIVITY_PERMISSION_KEYS,
  ...OPPORTUNITY_PERMISSION_KEYS,
  ...OFFERING_PERMISSION_KEYS,
] as const

/**
 * 所有単位ごとの権限key。App contextはディレクトリ名で引ける。
 * api-compositionは所有するApp contextが無く、API compositionに残るkey。
 */
export const PERMISSION_KEYS_BY_CONTEXT = {
  system: [...SYSTEM_PERMISSION_KEYS, ...SYSTEM_FEATURE_PERMISSION_KEYS],
  "api-composition": API_COMPOSITION_PERMISSION_KEYS,
  review: REVIEW_PERMISSION_KEYS,
  collection: COLLECTION_PERMISSION_KEYS,
  routine: ROUTINE_PERMISSION_KEYS,
  project: PROJECT_PERMISSION_KEYS,
  plan: PLAN_PERMISSION_KEYS,
  counterparty: COUNTERPARTY_PERMISSION_KEYS,
  contact: CONTACT_PERMISSION_KEYS,
  organization: ORGANIZATION_PERMISSION_KEYS,
  person: PERSON_PERMISSION_KEYS,
  affiliation: AFFILIATION_PERMISSION_KEYS,
  survey: [...SURVEY_PERMISSION_KEYS, ...SURVEY_RESPONSE_PERMISSION_KEYS],
  meeting: MEETING_PERMISSION_KEYS,
  development: DEVELOPMENT_PERMISSION_KEYS,
  document: DOCUMENT_PERMISSION_KEYS,
  announcement: ANNOUNCEMENT_PERMISSION_KEYS,
  leave: LEAVE_PERMISSION_KEYS,
  schedule: SCHEDULE_PERMISSION_KEYS,
  shift: SHIFT_PERMISSION_KEYS,
  equipment: EQUIPMENT_PERMISSION_KEYS,
  booking: BOOKING_PERMISSION_KEYS,
  license: LICENSE_PERMISSION_KEYS,
  objective: OBJECTIVE_PERMISSION_KEYS,
  recognition: RECOGNITION_PERMISSION_KEYS,
  recruitment: RECRUITMENT_PERMISSION_KEYS,
  order: ORDER_PERMISSION_KEYS,
  target: TARGET_PERMISSION_KEYS,
  contract: CONTRACT_PERMISSION_KEYS,
  purchase: PURCHASE_PERMISSION_KEYS,
  tax: TAX_PERMISSION_KEYS,
  journal: JOURNAL_PERMISSION_KEYS,
  budget: BUDGET_PERMISSION_KEYS,
  "fixed-asset": FIXED_ASSET_PERMISSION_KEYS,
  regulation: REGULATION_PERMISSION_KEYS,
  shareholder: SHAREHOLDER_PERMISSION_KEYS,
  resolution: RESOLUTION_PERMISSION_KEYS,
  inquiry: INQUIRY_PERMISSION_KEYS,
  privacy: PRIVACY_PERMISSION_KEYS,
  incident: INCIDENT_PERMISSION_KEYS,
  whistleblowing: WHISTLEBLOWING_PERMISSION_KEYS,
  invoice: INVOICE_PERMISSION_KEYS,
  expense: EXPENSE_PERMISSION_KEYS,
  quotation: QUOTATION_PERMISSION_KEYS,
  activity: ACTIVITY_PERMISSION_KEYS,
  opportunity: OPPORTUNITY_PERMISSION_KEYS,
  offering: OFFERING_PERMISSION_KEYS,
} as const

export type PermissionContext = keyof typeof PERMISSION_KEYS_BY_CONTEXT

export const permissionKeySchema = z.enum(PERMISSION_KEYS)
export type PermissionKey = z.infer<typeof permissionKeySchema>
