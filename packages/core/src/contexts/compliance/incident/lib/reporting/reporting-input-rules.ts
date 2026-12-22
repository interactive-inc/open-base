import { z } from "zod"

export type IncidentCategories = z.infer<typeof incidentCategoriesSchema>
export type IncidentReportKind = (typeof INCIDENT_REPORT_KINDS)[number]
export type IncidentDeadlineKind = (typeof INCIDENT_DEADLINES)[number]

export type IncidentFacts = Readonly<{
  discovered_at: string
  categories: IncidentCategories
  affected_people: Readonly<{ estimate: number; basis: string }> | null
}>

/**
 * 報告の対象になりうる事態の区分（施行規則7条各号）。要配慮個人情報、財産的な被害のおそれ、不正の目的のおそれ、
 * 本人の数が1,000人を超えること。利用者が記録した事実で、この基盤は区分に当たるかを判定しない。
 */
const incidentCategoriesSchema = z.strictObject({
  special_care: z.boolean(),
  financial_damage: z.boolean(),
  unlawful_purpose: z.boolean(),
  over_thousand: z.boolean(),
})

/**
 * 報告と通知の種類。委員会への速報（`preliminary_report`）と確報（`final_report`）、GDPRの監督機関への通知
 * （`gdpr_notification`）、本人への通知（`person_notice`）、その他。
 */
const INCIDENT_REPORT_KINDS = [
  "preliminary_report",
  "final_report",
  "gdpr_notification",
  "person_notice",
  "other",
] as const

/** 期限の種類。速報、確報、GDPRの通知。 */
const INCIDENT_DEADLINES = ["preliminary", "final", "gdpr"] as const
export const reportingInputRules = Object.freeze({
  incidentCategoriesSchema,
  INCIDENT_REPORT_KINDS,
  INCIDENT_DEADLINES,
})
