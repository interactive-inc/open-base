import type { API_COMPOSITION_PERMISSION_ENTRIES } from "@/api/http/permissions/api-composition-permission-entry.catalog"
import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/permissions"
import { COLLECTION_PERMISSION_KEYS } from "@open-base/core/app/collection/permissions"
import { ROUTINE_PERMISSION_KEYS } from "@open-base/core/work/routine/permissions"
import { PROJECT_PERMISSION_KEYS } from "@open-base/core/work/project/permissions"
import { PLAN_PERMISSION_KEYS } from "@open-base/core/work/plan/permissions"
import { COUNTERPARTY_PERMISSION_KEYS } from "@open-base/core/external/counterparty/permissions"
import { BANK_ACCOUNT_PERMISSION_KEYS } from "@open-base/core/external/bank-account/permissions"
import { CREDIT_LIMIT_PERMISSION_KEYS } from "@open-base/core/external/credit-limit/permissions"
import { SCREENING_PERMISSION_KEYS } from "@open-base/core/external/screening/permissions"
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
import { VEHICLE_PERMISSION_KEYS } from "@open-base/core/asset/vehicle/permissions"
import { INVENTORY_PERMISSION_KEYS } from "@open-base/core/commerce/inventory/permissions"
import { DRIVING_PERMISSION_KEYS } from "@open-base/core/safety/driving/permissions"
import { COMMITTEE_PERMISSION_KEYS } from "@open-base/core/safety/committee/permissions"
import { ACCIDENT_PERMISSION_KEYS } from "@open-base/core/safety/accident/permissions"
import { HEALTH_PERMISSION_KEYS } from "@open-base/core/safety/health/permissions"
import { OBJECTIVE_PERMISSION_KEYS } from "@open-base/core/goal/objective/permissions"
import { RECOGNITION_PERMISSION_KEYS } from "@open-base/core/talent/recognition/permissions"
import { RECRUITMENT_PERMISSION_KEYS } from "@open-base/core/talent/recruitment/permissions"
import { ORDER_PERMISSION_KEYS } from "@open-base/core/commerce/order/permissions"
import { TARGET_PERMISSION_KEYS } from "@open-base/core/commerce/target/permissions"
import { CONTRACT_PERMISSION_KEYS } from "@open-base/core/commerce/contract/permissions"
import { PURCHASE_PERMISSION_KEYS } from "@open-base/core/commerce/purchase/permissions"
import { SIGNATURE_PERMISSION_KEYS } from "@open-base/core/commerce/signature/permissions"
import { TAX_PERMISSION_KEYS } from "@open-base/core/accounting/tax/permissions"
import { JOURNAL_PERMISSION_KEYS } from "@open-base/core/accounting/journal/permissions"
import { BUDGET_PERMISSION_KEYS } from "@open-base/core/accounting/budget/permissions"
import { FIXED_ASSET_PERMISSION_KEYS } from "@open-base/core/accounting/fixed-asset/permissions"
import { REGULATION_PERMISSION_KEYS } from "@open-base/core/governance/regulation/permissions"
import { SHAREHOLDER_PERMISSION_KEYS } from "@open-base/core/governance/shareholder/permissions"
import { RESOLUTION_PERMISSION_KEYS } from "@open-base/core/governance/resolution/permissions"
import { FEEDBACK_PERMISSION_KEYS } from "@open-base/core/support/feedback/permissions"
import { INQUIRY_PERMISSION_KEYS } from "@open-base/core/support/inquiry/permissions"
import { PRIVACY_PERMISSION_KEYS } from "@open-base/core/compliance/privacy/permissions"
import { INCIDENT_PERMISSION_KEYS } from "@open-base/core/compliance/incident/permissions"
import { WHISTLEBLOWING_PERMISSION_KEYS } from "@open-base/core/compliance/whistleblowing/permissions"
import { INVOICE_PERMISSION_KEYS } from "@open-base/core/accounting/invoice/permissions"
import { BILLING_PERMISSION_KEYS } from "@open-base/core/accounting/billing/permissions"
import { PROFITABILITY_PERMISSION_KEYS } from "@open-base/core/accounting/profitability/permissions"
import { CASH_PERMISSION_KEYS } from "@open-base/core/accounting/cash/permissions"
import { PAYROLL_PERMISSION_KEYS } from "@open-base/core/accounting/payroll/permissions"
import { REVENUE_PERMISSION_KEYS } from "@open-base/core/accounting/revenue/permissions"
import { PAYMENT_REQUEST_PERMISSION_KEYS } from "@open-base/core/accounting/payment-request/permissions"
import { EXPENSE_PERMISSION_KEYS } from "@open-base/core/accounting/expense/permissions"
import { QUOTATION_PERMISSION_KEYS } from "@open-base/core/commerce/quotation/permissions"
import { ACTIVITY_PERMISSION_KEYS } from "@open-base/core/commerce/activity/permissions"
import { OPPORTUNITY_PERMISSION_KEYS } from "@open-base/core/commerce/opportunity/permissions"
import { CAMPAIGN_PERMISSION_KEYS } from "@open-base/core/marketing/campaign/permissions"
import { LEAD_PERMISSION_KEYS } from "@open-base/core/marketing/lead/permissions"
import { OFFERING_PERMISSION_KEYS } from "@open-base/core/catalog/offering/permissions"
import {
  SYSTEM_FEATURE_PERMISSION_KEYS,
  SYSTEM_PERMISSION_KEYS,
} from "@open-base/core/system/authorization/permissions"

/** 各bounded contextが所有する権限語彙を、APIとDB投影のために合成する。 */
const PERMISSION_KEYS = [
  ...SYSTEM_PERMISSION_KEYS,
  ...SYSTEM_FEATURE_PERMISSION_KEYS,
  ...REVIEW_PERMISSION_KEYS,
  ...COLLECTION_PERMISSION_KEYS,
  ...ROUTINE_PERMISSION_KEYS,
  ...PROJECT_PERMISSION_KEYS,
  ...PLAN_PERMISSION_KEYS,
  ...COUNTERPARTY_PERMISSION_KEYS,
  ...BANK_ACCOUNT_PERMISSION_KEYS,
  ...CREDIT_LIMIT_PERMISSION_KEYS,
  ...SCREENING_PERMISSION_KEYS,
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
  ...VEHICLE_PERMISSION_KEYS,
  ...INVENTORY_PERMISSION_KEYS,
  ...DRIVING_PERMISSION_KEYS,
  ...COMMITTEE_PERMISSION_KEYS,
  ...ACCIDENT_PERMISSION_KEYS,
  ...HEALTH_PERMISSION_KEYS,
  ...OBJECTIVE_PERMISSION_KEYS,
  ...RECOGNITION_PERMISSION_KEYS,
  ...RECRUITMENT_PERMISSION_KEYS,
  ...ORDER_PERMISSION_KEYS,
  ...TARGET_PERMISSION_KEYS,
  ...CONTRACT_PERMISSION_KEYS,
  ...PURCHASE_PERMISSION_KEYS,
  ...SIGNATURE_PERMISSION_KEYS,
  ...TAX_PERMISSION_KEYS,
  ...JOURNAL_PERMISSION_KEYS,
  ...BUDGET_PERMISSION_KEYS,
  ...FIXED_ASSET_PERMISSION_KEYS,
  ...REGULATION_PERMISSION_KEYS,
  ...SHAREHOLDER_PERMISSION_KEYS,
  ...RESOLUTION_PERMISSION_KEYS,
  ...FEEDBACK_PERMISSION_KEYS,
  ...INQUIRY_PERMISSION_KEYS,
  ...PRIVACY_PERMISSION_KEYS,
  ...INCIDENT_PERMISSION_KEYS,
  ...WHISTLEBLOWING_PERMISSION_KEYS,
  ...INVOICE_PERMISSION_KEYS,
  ...BILLING_PERMISSION_KEYS,
  ...REVENUE_PERMISSION_KEYS,
  ...PROFITABILITY_PERMISSION_KEYS,
  ...CASH_PERMISSION_KEYS,
  ...PAYROLL_PERMISSION_KEYS,
  ...PAYMENT_REQUEST_PERMISSION_KEYS,
  ...EXPENSE_PERMISSION_KEYS,
  ...QUOTATION_PERMISSION_KEYS,
  ...ACTIVITY_PERMISSION_KEYS,
  ...OPPORTUNITY_PERMISSION_KEYS,
  ...CAMPAIGN_PERMISSION_KEYS,
  ...LEAD_PERMISSION_KEYS,
  ...OFFERING_PERMISSION_KEYS,
] as const

export type PermissionKey =
  | (typeof PERMISSION_KEYS)[number]
  | (typeof API_COMPOSITION_PERMISSION_ENTRIES)[number]["key"]
