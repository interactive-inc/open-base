import { REVIEW_PERMISSION_ENTRIES } from "@open-base/core/talent/review/permissions"
import { COLLECTION_PERMISSION_ENTRIES } from "@open-base/core/app/collection/permissions"
import { ROUTINE_PERMISSION_ENTRIES } from "@open-base/core/work/routine/permissions"
import { PROJECT_PERMISSION_ENTRIES } from "@open-base/core/work/project/permissions"
import { PLAN_PERMISSION_ENTRIES } from "@open-base/core/work/plan/permissions"
import { COUNTERPARTY_PERMISSION_ENTRIES } from "@open-base/core/external/counterparty/permissions"
import { BANK_ACCOUNT_PERMISSION_ENTRIES } from "@open-base/core/external/bank-account/permissions"
import { CREDIT_LIMIT_PERMISSION_ENTRIES } from "@open-base/core/external/credit-limit/permissions"
import { SCREENING_PERMISSION_ENTRIES } from "@open-base/core/external/screening/permissions"
import { CONTACT_PERMISSION_ENTRIES } from "@open-base/core/external/contact/permissions"
import { ORGANIZATION_PERMISSION_ENTRIES } from "@open-base/core/external/organization/permissions"
import { AFFILIATION_PERMISSION_ENTRIES } from "@open-base/core/external/affiliation/permissions"
import { PERSON_PERMISSION_ENTRIES } from "@open-base/core/external/person/permissions"
import {
  SURVEY_RESPONSE_PERMISSION_ENTRIES,
  SURVEY_PERMISSION_ENTRIES,
} from "@open-base/core/talent/survey/permissions"
import { MEETING_PERMISSION_ENTRIES } from "@open-base/core/talent/meeting/permissions"
import { DEVELOPMENT_PERMISSION_ENTRIES } from "@open-base/core/talent/development/permissions"
import { DOCUMENT_PERMISSION_ENTRIES } from "@open-base/core/knowledge/document/permissions"
import { ANNOUNCEMENT_PERMISSION_ENTRIES } from "@open-base/core/knowledge/announcement/permissions"
import { LEAVE_PERMISSION_ENTRIES } from "@open-base/core/attendance/leave/permissions"
import { SCHEDULE_PERMISSION_ENTRIES } from "@open-base/core/attendance/schedule/permissions"
import { SHIFT_PERMISSION_ENTRIES } from "@open-base/core/attendance/shift/permissions"
import { EQUIPMENT_PERMISSION_ENTRIES } from "@open-base/core/asset/equipment/permissions"
import { BOOKING_PERMISSION_ENTRIES } from "@open-base/core/asset/booking/permissions"
import { LICENSE_PERMISSION_ENTRIES } from "@open-base/core/asset/license/permissions"
import { VEHICLE_PERMISSION_ENTRIES } from "@open-base/core/asset/vehicle/permissions"
import { INVENTORY_PERMISSION_ENTRIES } from "@open-base/core/commerce/inventory/permissions"
import { DRIVING_PERMISSION_ENTRIES } from "@open-base/core/safety/driving/permissions"
import { COMMITTEE_PERMISSION_ENTRIES } from "@open-base/core/safety/committee/permissions"
import { ACCIDENT_PERMISSION_ENTRIES } from "@open-base/core/safety/accident/permissions"
import { HEALTH_PERMISSION_ENTRIES } from "@open-base/core/safety/health/permissions"
import { OBJECTIVE_PERMISSION_ENTRIES } from "@open-base/core/goal/objective/permissions"
import { RECOGNITION_PERMISSION_ENTRIES } from "@open-base/core/talent/recognition/permissions"
import { RECRUITMENT_PERMISSION_ENTRIES } from "@open-base/core/talent/recruitment/permissions"
import { ORDER_PERMISSION_ENTRIES } from "@open-base/core/commerce/order/permissions"
import { TARGET_PERMISSION_ENTRIES } from "@open-base/core/commerce/target/permissions"
import { CONTRACT_PERMISSION_ENTRIES } from "@open-base/core/commerce/contract/permissions"
import { PURCHASE_PERMISSION_ENTRIES } from "@open-base/core/commerce/purchase/permissions"
import { SIGNATURE_PERMISSION_ENTRIES } from "@open-base/core/commerce/signature/permissions"
import { TAX_PERMISSION_ENTRIES } from "@open-base/core/accounting/tax/permissions"
import { JOURNAL_PERMISSION_ENTRIES } from "@open-base/core/accounting/journal/permissions"
import { BUDGET_PERMISSION_ENTRIES } from "@open-base/core/accounting/budget/permissions"
import { FIXED_ASSET_PERMISSION_ENTRIES } from "@open-base/core/accounting/fixed-asset/permissions"
import { REGULATION_PERMISSION_ENTRIES } from "@open-base/core/governance/regulation/permissions"
import { SHAREHOLDER_PERMISSION_ENTRIES } from "@open-base/core/governance/shareholder/permissions"
import { RESOLUTION_PERMISSION_ENTRIES } from "@open-base/core/governance/resolution/permissions"
import { FEEDBACK_PERMISSION_ENTRIES } from "@open-base/core/support/feedback/permissions"
import { INQUIRY_PERMISSION_ENTRIES } from "@open-base/core/support/inquiry/permissions"
import { PRIVACY_PERMISSION_ENTRIES } from "@open-base/core/compliance/privacy/permissions"
import { INCIDENT_PERMISSION_ENTRIES } from "@open-base/core/compliance/incident/permissions"
import { WHISTLEBLOWING_PERMISSION_ENTRIES } from "@open-base/core/compliance/whistleblowing/permissions"
import { INVOICE_PERMISSION_ENTRIES } from "@open-base/core/accounting/invoice/permissions"
import { BILLING_PERMISSION_ENTRIES } from "@open-base/core/accounting/billing/permissions"
import { PROFITABILITY_PERMISSION_ENTRIES } from "@open-base/core/accounting/profitability/permissions"
import { CASH_PERMISSION_ENTRIES } from "@open-base/core/accounting/cash/permissions"
import { PAYROLL_PERMISSION_ENTRIES } from "@open-base/core/accounting/payroll/permissions"
import { REVENUE_PERMISSION_ENTRIES } from "@open-base/core/accounting/revenue/permissions"
import { PAYMENT_REQUEST_PERMISSION_ENTRIES } from "@open-base/core/accounting/payment-request/permissions"
import { EXPENSE_PERMISSION_ENTRIES } from "@open-base/core/accounting/expense/permissions"
import { QUOTATION_PERMISSION_ENTRIES } from "@open-base/core/commerce/quotation/permissions"
import { ACTIVITY_PERMISSION_ENTRIES } from "@open-base/core/commerce/activity/permissions"
import { OPPORTUNITY_PERMISSION_ENTRIES } from "@open-base/core/commerce/opportunity/permissions"
import { CAMPAIGN_PERMISSION_ENTRIES } from "@open-base/core/marketing/campaign/permissions"
import { LEAD_PERMISSION_ENTRIES } from "@open-base/core/marketing/lead/permissions"
import { OFFERING_PERMISSION_ENTRIES } from "@open-base/core/catalog/offering/permissions"
import { API_COMPOSITION_PERMISSION_ENTRIES } from "@/api/http/permissions/api-composition-permission-entry.catalog"
import { SYSTEM_PERMISSION_ENTRIES } from "@/api/http/permissions/system-permission-entry.catalog"
import { SYSTEM_FEATURE_PERMISSION_ENTRIES } from "@open-base/core/system/authorization/permissions"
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
  ...BANK_ACCOUNT_PERMISSION_ENTRIES,
  ...CREDIT_LIMIT_PERMISSION_ENTRIES,
  ...SCREENING_PERMISSION_ENTRIES,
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
  ...VEHICLE_PERMISSION_ENTRIES,
  ...INVENTORY_PERMISSION_ENTRIES,
  ...DRIVING_PERMISSION_ENTRIES,
  ...COMMITTEE_PERMISSION_ENTRIES,
  ...ACCIDENT_PERMISSION_ENTRIES,
  ...HEALTH_PERMISSION_ENTRIES,
  ...OBJECTIVE_PERMISSION_ENTRIES,
  ...RECOGNITION_PERMISSION_ENTRIES,
  ...RECRUITMENT_PERMISSION_ENTRIES,
  ...ORDER_PERMISSION_ENTRIES,
  ...TARGET_PERMISSION_ENTRIES,
  ...CONTRACT_PERMISSION_ENTRIES,
  ...PURCHASE_PERMISSION_ENTRIES,
  ...SIGNATURE_PERMISSION_ENTRIES,
  ...TAX_PERMISSION_ENTRIES,
  ...JOURNAL_PERMISSION_ENTRIES,
  ...BUDGET_PERMISSION_ENTRIES,
  ...FIXED_ASSET_PERMISSION_ENTRIES,
  ...REGULATION_PERMISSION_ENTRIES,
  ...SHAREHOLDER_PERMISSION_ENTRIES,
  ...RESOLUTION_PERMISSION_ENTRIES,
  ...FEEDBACK_PERMISSION_ENTRIES,
  ...INQUIRY_PERMISSION_ENTRIES,
  ...PRIVACY_PERMISSION_ENTRIES,
  ...INCIDENT_PERMISSION_ENTRIES,
  ...WHISTLEBLOWING_PERMISSION_ENTRIES,
  ...INVOICE_PERMISSION_ENTRIES,
  ...BILLING_PERMISSION_ENTRIES,
  ...REVENUE_PERMISSION_ENTRIES,
  ...PROFITABILITY_PERMISSION_ENTRIES,
  ...CASH_PERMISSION_ENTRIES,
  ...PAYROLL_PERMISSION_ENTRIES,
  ...PAYMENT_REQUEST_PERMISSION_ENTRIES,
  ...EXPENSE_PERMISSION_ENTRIES,
  ...QUOTATION_PERMISSION_ENTRIES,
  ...ACTIVITY_PERMISSION_ENTRIES,
  ...OPPORTUNITY_PERMISSION_ENTRIES,
  ...CAMPAIGN_PERMISSION_ENTRIES,
  ...LEAD_PERMISSION_ENTRIES,
  ...OFFERING_PERMISSION_ENTRIES,
] satisfies ReadonlyArray<PermissionEntry>
