import { REVIEW_PERMISSION_KEYS } from "@/contexts/talent/review/domain/catalogs/review-permission.catalog"
import { APP_PERMISSION_KEYS } from "@/contexts/app/collection/domain/catalogs/app-permission.catalog"
import { WORK_EXECUTION_PERMISSION_KEYS } from "@/contexts/work/routine/domain/catalogs/work-permission.catalog"
import { CLIENT_PROJECT_PERMISSION_KEYS } from "@/contexts/work/project/domain/catalogs/client-project-permission.catalog"
import { CUSTOMER_PERMISSION_KEYS } from "@/contexts/party/counterparty/domain/catalogs/customer-permission.catalog"
import { CONTACT_PERMISSION_KEYS } from "@/contexts/party/contact/domain/catalogs/contact-permission.catalog"
import { RESPONSE_PERMISSION_KEYS } from "@/contexts/talent/survey/domain/catalogs/response-permission.catalog"
import { SURVEY_PERMISSION_KEYS } from "@/contexts/talent/survey/domain/catalogs/survey-permission.catalog"
import { MEETING_PERMISSION_KEYS } from "@/contexts/talent/meeting/domain/catalogs/meeting-permission.catalog"
import { DEVELOPMENT_PERMISSION_KEYS } from "@/contexts/talent/development/domain/catalogs/development-permission.catalog"
import { ARTICLE_PERMISSION_KEYS } from "@/contexts/knowledge/document/domain/catalogs/article-permission.catalog"
import { LEAVE_PERMISSION_KEYS } from "@/contexts/attendance/leave/domain/catalogs/leave-permission.catalog"
import { SCHEDULE_PERMISSION_KEYS } from "@/contexts/attendance/schedule/domain/catalogs/schedule-permission.catalog"
import { SHIFT_PERMISSION_KEYS } from "@/contexts/attendance/shift/domain/catalogs/shift-permission.catalog"
import { ASSET_PERMISSION_KEYS } from "@/contexts/asset/equipment/domain/catalogs/asset-permission.catalog"
import { BOOKING_PERMISSION_KEYS } from "@/contexts/asset/booking/domain/catalogs/booking-permission.catalog"
import { RECOGNITION_PERMISSION_KEYS } from "@/contexts/talent/recognition/domain/catalogs/recognition-permission.catalog"
import { ORDER_PERMISSION_KEYS } from "@/contexts/commerce/order/domain/catalogs/order-permission.catalog"
import { QUOTATION_PERMISSION_KEYS } from "@/contexts/commerce/quotation/domain/catalogs/quotation-permission.catalog"
import { ACTIVITY_PERMISSION_KEYS } from "@/contexts/commerce/activity/domain/catalogs/activity-permission.catalog"
import { OPPORTUNITY_PERMISSION_KEYS } from "@/contexts/commerce/opportunity/domain/catalogs/opportunity-permission.catalog"
import { OFFERING_PERMISSION_KEYS } from "@/contexts/catalog/offering/domain/catalogs/offering-permission.catalog"
import { API_COMPOSITION_PERMISSION_KEYS } from "@/api/http/permissions/api-composition-permission-key.catalog"
import { SYSTEM_FEATURE_PERMISSION_KEYS } from "@/contexts/system/authorization/domain/catalogs/iam/system-feature-permission-key.catalog"
import { SYSTEM_PERMISSION_KEYS } from "@/contexts/system/authorization/domain/catalogs/iam/system-permission-key.catalog"
import { z } from "zod"

/** 各bounded contextが所有する権限語彙を、APIとDB投影のために合成する。 */
export const PERMISSION_KEYS = [
  ...SYSTEM_PERMISSION_KEYS,
  ...SYSTEM_FEATURE_PERMISSION_KEYS,
  ...API_COMPOSITION_PERMISSION_KEYS,
  ...REVIEW_PERMISSION_KEYS,
  ...APP_PERMISSION_KEYS,
  ...WORK_EXECUTION_PERMISSION_KEYS,
  ...CLIENT_PROJECT_PERMISSION_KEYS,
  ...CUSTOMER_PERMISSION_KEYS,
  ...CONTACT_PERMISSION_KEYS,
  ...RESPONSE_PERMISSION_KEYS,
  ...SURVEY_PERMISSION_KEYS,
  ...MEETING_PERMISSION_KEYS,
  ...DEVELOPMENT_PERMISSION_KEYS,
  ...ARTICLE_PERMISSION_KEYS,
  ...LEAVE_PERMISSION_KEYS,
  ...SCHEDULE_PERMISSION_KEYS,
  ...SHIFT_PERMISSION_KEYS,
  ...ASSET_PERMISSION_KEYS,
  ...BOOKING_PERMISSION_KEYS,
  ...RECOGNITION_PERMISSION_KEYS,
  ...ORDER_PERMISSION_KEYS,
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
  reviews: REVIEW_PERMISSION_KEYS,
  apps: APP_PERMISSION_KEYS,
  work: WORK_EXECUTION_PERMISSION_KEYS,
  "client-project": CLIENT_PROJECT_PERMISSION_KEYS,
  customer: CUSTOMER_PERMISSION_KEYS,
  contact: CONTACT_PERMISSION_KEYS,
  response: RESPONSE_PERMISSION_KEYS,
  survey: SURVEY_PERMISSION_KEYS,
  meeting: MEETING_PERMISSION_KEYS,
  development: DEVELOPMENT_PERMISSION_KEYS,
  article: ARTICLE_PERMISSION_KEYS,
  leave: LEAVE_PERMISSION_KEYS,
  schedule: SCHEDULE_PERMISSION_KEYS,
  shift: SHIFT_PERMISSION_KEYS,
  asset: ASSET_PERMISSION_KEYS,
  booking: BOOKING_PERMISSION_KEYS,
  recognition: RECOGNITION_PERMISSION_KEYS,
  order: ORDER_PERMISSION_KEYS,
  quotation: QUOTATION_PERMISSION_KEYS,
  activity: ACTIVITY_PERMISSION_KEYS,
  opportunity: OPPORTUNITY_PERMISSION_KEYS,
  offering: OFFERING_PERMISSION_KEYS,
} as const

export type PermissionContext = keyof typeof PERMISSION_KEYS_BY_CONTEXT

export const permissionKeySchema = z.enum(PERMISSION_KEYS)
export type PermissionKey = z.infer<typeof permissionKeySchema>
