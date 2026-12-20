import { REVIEW_PERMISSION_ENTRIES } from "@open-base/core/talent/review/domain/catalogs/review-permission.catalog"
import { COLLECTION_PERMISSION_ENTRIES } from "@open-base/core/app/collection/domain/catalogs/collection-permission.catalog"
import { ROUTINE_PERMISSION_ENTRIES } from "@open-base/core/work/routine/domain/catalogs/routine-permission.catalog"
import { PROJECT_PERMISSION_ENTRIES } from "@open-base/core/work/project/domain/catalogs/project-permission.catalog"
import { PLAN_PERMISSION_ENTRIES } from "@open-base/core/work/plan/domain/catalogs/plan-permission.catalog"
import { COUNTERPARTY_PERMISSION_ENTRIES } from "@open-base/core/external/counterparty/domain/catalogs/counterparty-permission.catalog"
import { CONTACT_PERMISSION_ENTRIES } from "@open-base/core/external/contact/domain/catalogs/contact-permission.catalog"
import { ORGANIZATION_PERMISSION_ENTRIES } from "@open-base/core/external/organization/domain/catalogs/organization-permission.catalog"
import { AFFILIATION_PERMISSION_ENTRIES } from "@open-base/core/external/affiliation/domain/catalogs/affiliation-permission.catalog"
import { PERSON_PERMISSION_ENTRIES } from "@open-base/core/external/person/domain/catalogs/person-permission.catalog"
import { SURVEY_RESPONSE_PERMISSION_ENTRIES } from "@open-base/core/talent/survey/domain/catalogs/survey-response-permission.catalog"
import { SURVEY_PERMISSION_ENTRIES } from "@open-base/core/talent/survey/domain/catalogs/survey-permission.catalog"
import { MEETING_PERMISSION_ENTRIES } from "@open-base/core/talent/meeting/domain/catalogs/meeting-permission.catalog"
import { DEVELOPMENT_PERMISSION_ENTRIES } from "@open-base/core/talent/development/domain/catalogs/development-permission.catalog"
import { DOCUMENT_PERMISSION_ENTRIES } from "@open-base/core/knowledge/document/domain/catalogs/document-permission.catalog"
import { ANNOUNCEMENT_PERMISSION_ENTRIES } from "@open-base/core/knowledge/announcement/domain/catalogs/announcement-permission.catalog"
import { LEAVE_PERMISSION_ENTRIES } from "@open-base/core/attendance/leave/domain/catalogs/leave-permission.catalog"
import { SCHEDULE_PERMISSION_ENTRIES } from "@open-base/core/attendance/schedule/domain/catalogs/schedule-permission.catalog"
import { SHIFT_PERMISSION_ENTRIES } from "@open-base/core/attendance/shift/domain/catalogs/shift-permission.catalog"
import { EQUIPMENT_PERMISSION_ENTRIES } from "@open-base/core/asset/equipment/domain/catalogs/equipment-permission.catalog"
import { BOOKING_PERMISSION_ENTRIES } from "@open-base/core/asset/booking/domain/catalogs/booking-permission.catalog"
import { LICENSE_PERMISSION_ENTRIES } from "@open-base/core/asset/license/domain/catalogs/license-permission.catalog"
import { OBJECTIVE_PERMISSION_ENTRIES } from "@open-base/core/goal/objective/domain/catalogs/objective-permission.catalog"
import { RECOGNITION_PERMISSION_ENTRIES } from "@open-base/core/talent/recognition/domain/catalogs/recognition-permission.catalog"
import { RECRUITMENT_PERMISSION_ENTRIES } from "@open-base/core/talent/recruitment/domain/catalogs/recruitment-permission.catalog"
import { ORDER_PERMISSION_ENTRIES } from "@open-base/core/commerce/order/domain/catalogs/order-permission.catalog"
import { TARGET_PERMISSION_ENTRIES } from "@open-base/core/commerce/target/domain/catalogs/target-permission.catalog"
import { CONTRACT_PERMISSION_ENTRIES } from "@open-base/core/commerce/contract/domain/catalogs/contract-permission.catalog"
import { PURCHASE_PERMISSION_ENTRIES } from "@open-base/core/commerce/purchase/domain/catalogs/purchase-permission.catalog"
import { TAX_PERMISSION_ENTRIES } from "@open-base/core/accounting/tax/domain/catalogs/tax-permission.catalog"
import { JOURNAL_PERMISSION_ENTRIES } from "@open-base/core/accounting/journal/domain/catalogs/journal-permission.catalog"
import { BUDGET_PERMISSION_ENTRIES } from "@open-base/core/accounting/budget/domain/catalogs/budget-permission.catalog"
import { FIXED_ASSET_PERMISSION_ENTRIES } from "@open-base/core/accounting/fixed-asset/domain/catalogs/fixed-asset-permission.catalog"
import { REGULATION_PERMISSION_ENTRIES } from "@open-base/core/governance/regulation/domain/catalogs/regulation-permission.catalog"
import { SHAREHOLDER_PERMISSION_ENTRIES } from "@open-base/core/governance/shareholder/domain/catalogs/shareholder-permission.catalog"
import { RESOLUTION_PERMISSION_ENTRIES } from "@open-base/core/governance/resolution/domain/catalogs/resolution-permission.catalog"
import { INQUIRY_PERMISSION_ENTRIES } from "@open-base/core/support/inquiry/domain/catalogs/inquiry-permission.catalog"
import { PRIVACY_PERMISSION_ENTRIES } from "@open-base/core/compliance/privacy/domain/catalogs/privacy-permission.catalog"
import { INCIDENT_PERMISSION_ENTRIES } from "@open-base/core/compliance/incident/domain/catalogs/incident-permission.catalog"
import { WHISTLEBLOWING_PERMISSION_ENTRIES } from "@open-base/core/compliance/whistleblowing/domain/catalogs/whistleblowing-permission.catalog"
import { INVOICE_PERMISSION_ENTRIES } from "@open-base/core/accounting/invoice/domain/catalogs/invoice-permission.catalog"
import { EXPENSE_PERMISSION_ENTRIES } from "@open-base/core/accounting/expense/domain/catalogs/expense-permission.catalog"
import { QUOTATION_PERMISSION_ENTRIES } from "@open-base/core/commerce/quotation/domain/catalogs/quotation-permission.catalog"
import { ACTIVITY_PERMISSION_ENTRIES } from "@open-base/core/commerce/activity/domain/catalogs/activity-permission.catalog"
import { OPPORTUNITY_PERMISSION_ENTRIES } from "@open-base/core/commerce/opportunity/domain/catalogs/opportunity-permission.catalog"
import { OFFERING_PERMISSION_ENTRIES } from "@open-base/core/catalog/offering/domain/catalogs/offering-permission.catalog"
import { API_COMPOSITION_PERMISSION_ENTRIES } from "@/api/http/permissions/api-composition-permission-entry.catalog"
import { SYSTEM_PERMISSION_ENTRIES } from "@/api/http/permissions/system-permission-entry.catalog"
import { SYSTEM_FEATURE_PERMISSION_ENTRIES } from "@open-base/core/system/authorization/domain/catalogs/iam/system-feature-permission-entry.catalog"
import type { PermissionKey } from "@/api/http/permissions/permission-key.catalog"

type PermissionEntry = {
  key: PermissionKey
  category: string
  featureKey: string | null
  description: string
}

/**
 * 全permissionのカタログ。keyとカテゴリ(UIグルーピング用)の対応を、所有contextから合成する。
 * permissionは "<domain>:<action>[:<scope>]" 形式の機械可読キー。
 * 語彙と表示メタデータの正本は所有するApp contextのentry catalogで、ここは束ねるだけにする。
 * PERMISSION_KEYSとのkey集合の一致、およびsystem_iam_role_permissionsの
 * seed行がこの集合に含まれることは api/tests/contracts/permission-catalog.contract.test.ts
 * が検査する。selfスコープ(本人==操作対象)はpermissionに載せず、
 * 所有者判定としてコードの不変条件に残す
 */
export const PERMISSION_CATALOG = [
  ...SYSTEM_PERMISSION_ENTRIES,
  ...SYSTEM_FEATURE_PERMISSION_ENTRIES,
  ...API_COMPOSITION_PERMISSION_ENTRIES,
  ...REVIEW_PERMISSION_ENTRIES,
  ...COLLECTION_PERMISSION_ENTRIES,
  ...ROUTINE_PERMISSION_ENTRIES,
  ...PROJECT_PERMISSION_ENTRIES,
  ...PLAN_PERMISSION_ENTRIES,
  ...COUNTERPARTY_PERMISSION_ENTRIES,
  ...CONTACT_PERMISSION_ENTRIES,
  ...ORGANIZATION_PERMISSION_ENTRIES,
  ...PERSON_PERMISSION_ENTRIES,
  ...AFFILIATION_PERMISSION_ENTRIES,
  ...SURVEY_RESPONSE_PERMISSION_ENTRIES,
  ...SURVEY_PERMISSION_ENTRIES,
  ...MEETING_PERMISSION_ENTRIES,
  ...DEVELOPMENT_PERMISSION_ENTRIES,
  ...DOCUMENT_PERMISSION_ENTRIES,
  ...ANNOUNCEMENT_PERMISSION_ENTRIES,
  ...LEAVE_PERMISSION_ENTRIES,
  ...SCHEDULE_PERMISSION_ENTRIES,
  ...SHIFT_PERMISSION_ENTRIES,
  ...EQUIPMENT_PERMISSION_ENTRIES,
  ...BOOKING_PERMISSION_ENTRIES,
  ...LICENSE_PERMISSION_ENTRIES,
  ...OBJECTIVE_PERMISSION_ENTRIES,
  ...RECOGNITION_PERMISSION_ENTRIES,
  ...RECRUITMENT_PERMISSION_ENTRIES,
  ...ORDER_PERMISSION_ENTRIES,
  ...TARGET_PERMISSION_ENTRIES,
  ...CONTRACT_PERMISSION_ENTRIES,
  ...PURCHASE_PERMISSION_ENTRIES,
  ...TAX_PERMISSION_ENTRIES,
  ...JOURNAL_PERMISSION_ENTRIES,
  ...BUDGET_PERMISSION_ENTRIES,
  ...FIXED_ASSET_PERMISSION_ENTRIES,
  ...REGULATION_PERMISSION_ENTRIES,
  ...SHAREHOLDER_PERMISSION_ENTRIES,
  ...RESOLUTION_PERMISSION_ENTRIES,
  ...INQUIRY_PERMISSION_ENTRIES,
  ...PRIVACY_PERMISSION_ENTRIES,
  ...INCIDENT_PERMISSION_ENTRIES,
  ...WHISTLEBLOWING_PERMISSION_ENTRIES,
  ...INVOICE_PERMISSION_ENTRIES,
  ...EXPENSE_PERMISSION_ENTRIES,
  ...QUOTATION_PERMISSION_ENTRIES,
  ...ACTIVITY_PERMISSION_ENTRIES,
  ...OPPORTUNITY_PERMISSION_ENTRIES,
  ...OFFERING_PERMISSION_ENTRIES,
] satisfies ReadonlyArray<PermissionEntry>
