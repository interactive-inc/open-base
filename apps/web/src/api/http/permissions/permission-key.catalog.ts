import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/permissions"
import { COLLECTION_PERMISSION_KEYS } from "@open-base/core/app/collection/permissions"
import { ROUTINE_PERMISSION_KEYS } from "@open-base/core/work/routine/permissions"
import { PROJECT_PERMISSION_KEYS } from "@open-base/core/work/project/permissions"
import { PLAN_PERMISSION_KEYS } from "@open-base/core/work/plan/permissions"
import { COUNTERPARTY_PERMISSION_KEYS } from "@open-base/core/external/counterparty/permissions"
import { CONTACT_PERMISSION_KEYS } from "@open-base/core/external/contact/permissions"
import { ORGANIZATION_PERMISSION_KEYS } from "@open-base/core/external/organization/permissions"
import { AFFILIATION_PERMISSION_KEYS } from "@open-base/core/external/affiliation/permissions"
import { PERSON_PERMISSION_KEYS } from "@open-base/core/external/person/permissions"
import {
  SURVEY_RESPONSE_PERMISSION_KEYS,
  SURVEY_PERMISSION_KEYS,
} from "@open-base/core/talent/survey/permissions"
import { MEETING_PERMISSION_KEYS } from "@open-base/core/talent/meeting/permissions"
import { DEVELOPMENT_PERMISSION_KEYS } from "@open-base/core/talent/development/permissions"
import { DOCUMENT_PERMISSION_KEYS } from "@open-base/core/knowledge/document/permissions"
import { ANNOUNCEMENT_PERMISSION_KEYS } from "@open-base/core/knowledge/announcement/permissions"
import { LEAVE_PERMISSION_KEYS } from "@open-base/core/attendance/leave/permissions"
import { SCHEDULE_PERMISSION_KEYS } from "@open-base/core/attendance/schedule/permissions"
import { SHIFT_PERMISSION_KEYS } from "@open-base/core/attendance/shift/permissions"
import { EQUIPMENT_PERMISSION_KEYS } from "@open-base/core/asset/equipment/permissions"
import { BOOKING_PERMISSION_KEYS } from "@open-base/core/asset/booking/permissions"
import { LICENSE_PERMISSION_KEYS } from "@open-base/core/asset/license/permissions"
import { OBJECTIVE_PERMISSION_KEYS } from "@open-base/core/goal/objective/permissions"
import { RECOGNITION_PERMISSION_KEYS } from "@open-base/core/talent/recognition/permissions"
import { RECRUITMENT_PERMISSION_KEYS } from "@open-base/core/talent/recruitment/permissions"
import { ORDER_PERMISSION_KEYS } from "@open-base/core/commerce/order/permissions"
import { TARGET_PERMISSION_KEYS } from "@open-base/core/commerce/target/permissions"
import { CONTRACT_PERMISSION_KEYS } from "@open-base/core/commerce/contract/permissions"
import { PURCHASE_PERMISSION_KEYS } from "@open-base/core/commerce/purchase/permissions"
import { TAX_PERMISSION_KEYS } from "@open-base/core/accounting/tax/permissions"
import { JOURNAL_PERMISSION_KEYS } from "@open-base/core/accounting/journal/permissions"
import { BUDGET_PERMISSION_KEYS } from "@open-base/core/accounting/budget/permissions"
import { FIXED_ASSET_PERMISSION_KEYS } from "@open-base/core/accounting/fixed-asset/permissions"
import { REGULATION_PERMISSION_KEYS } from "@open-base/core/governance/regulation/permissions"
import { SHAREHOLDER_PERMISSION_KEYS } from "@open-base/core/governance/shareholder/permissions"
import { RESOLUTION_PERMISSION_KEYS } from "@open-base/core/governance/resolution/permissions"
import { INQUIRY_PERMISSION_KEYS } from "@open-base/core/support/inquiry/permissions"
import { PRIVACY_PERMISSION_KEYS } from "@open-base/core/compliance/privacy/permissions"
import { INCIDENT_PERMISSION_KEYS } from "@open-base/core/compliance/incident/permissions"
import { WHISTLEBLOWING_PERMISSION_KEYS } from "@open-base/core/compliance/whistleblowing/permissions"
import { INVOICE_PERMISSION_KEYS } from "@open-base/core/accounting/invoice/permissions"
import { EXPENSE_PERMISSION_KEYS } from "@open-base/core/accounting/expense/permissions"
import { QUOTATION_PERMISSION_KEYS } from "@open-base/core/commerce/quotation/permissions"
import { ACTIVITY_PERMISSION_KEYS } from "@open-base/core/commerce/activity/permissions"
import { OPPORTUNITY_PERMISSION_KEYS } from "@open-base/core/commerce/opportunity/permissions"
import { OFFERING_PERMISSION_KEYS } from "@open-base/core/catalog/offering/permissions"
import { API_COMPOSITION_PERMISSION_KEYS } from "@/api/http/permissions/api-composition-permission-key.catalog"
import { SYSTEM_FEATURE_PERMISSION_KEYS } from "@open-base/core/system/authorization/lib/access/system-feature-permission-key"
import { SYSTEM_PERMISSION_KEYS } from "@open-base/core/system/authorization/lib/access/system-permission-key"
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
