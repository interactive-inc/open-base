import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const instant = z.iso
  .datetime({ offset: true })
  .refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 事故の種類。漏えい、滅失、毀損、不正なアクセス、誤送信、その他。 */
const INCIDENT_KINDS = [
  "leak",
  "loss",
  "damage",
  "unauthorized_access",
  "mis_sending",
  "other",
] as const

/** 事故の状態。対応中と終了。終了した事故は再開してから書き足す。 */
const INCIDENT_STATUSES = ["open", "closed"] as const

/**
 * 発見者。Systemの主体か、主体を持たない人や外部からの知らせを文字で残す。文字は受け取ったまま残し、名前で
 * 主体に結び付けない。
 */
const incidentDiscovererSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("principal"), principal_id: id }),
  z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
])

/**
 * 影響を受けた記録への参照。持ち主の種類（`external/person` のような分類とcontextの名前）、識別子、版だけを持ち、
 * 記録の中身は写さない。
 */
const incidentRecordReferenceSchema = z.strictObject({
  owner: z.string().regex(/^[a-z][a-z0-9-]{0,49}(?:\/[a-z][a-z0-9-]{0,49})?$/u, "owner kind"),
  id: z.string().min(1).max(200).regex(/^\S+$/u, "no whitespace"),
  revision: z.number().int().positive().max(2147483647),
})

/** 影響を受けた人数の見込みと、その見込みの根拠。 */
const incidentAffectedPeopleSchema = z.strictObject({
  estimate: z.number().int().min(0).max(1_000_000_000),
  basis: text(1000),
})

/**
 * 事故の版。発見した日時と発見者は最初の版から変えない。発見した日時は、会社のいずれかの部署が事態を知った時点で、
 * 報告の期限はこの時点から数える。題名と概要には個人データを書かず、影響を受けた記録は参照で持つ。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  summary: text(3000),
  kind: z.enum(INCIDENT_KINDS),
  discovered_at: instant,
  discoverer: incidentDiscovererSchema,
  /** 期限を知らせる担当者の従業員。未定なら null。 */
  assignee_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .nullable(),
  affected_records: z
    .array(incidentRecordReferenceSchema)
    .max(200)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate"),
  affected_people: incidentAffectedPeopleSchema.nullable(),
  categories: z.strictObject({
    special_care: z.boolean(),
    financial_damage: z.boolean(),
    unlawful_purpose: z.boolean(),
    over_thousand: z.boolean(),
  }),
  status: z.enum(INCIDENT_STATUSES),
  reason: text(3000),
})

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  summary: string
  kind: "other" | "damage" | "loss" | "leak" | "unauthorized_access" | "mis_sending"
  discovered_at: string
  discoverer: { type: "principal"; principal_id: string } | { type: "text"; description: string }
  assignee_employee_id: string | null
  affected_records: { owner: string; id: string; revision: number }[]
  affected_people: { estimate: number; basis: string } | null
  categories: {
    special_care: boolean
    financial_damage: boolean
    unlawful_purpose: boolean
    over_thousand: boolean
  }
  status: "closed" | "open"
  reason: string
}>

export class IncidentChange {
  readonly id
  readonly expected_revision
  readonly title
  readonly summary
  readonly kind
  readonly discovered_at
  readonly discoverer
  readonly assignee_employee_id
  readonly affected_records
  readonly affected_people
  readonly categories
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.summary = value.summary
    this.kind = value.kind
    this.discovered_at = value.discovered_at
    this.discoverer = value.discoverer
    this.assignee_employee_id = value.assignee_employee_id
    this.affected_records = value.affected_records
    this.affected_people = value.affected_people
    this.categories = value.categories
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
