import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

/** 社内の部署の識別子。同じ営業の見込み客が持つ `organization_id` は社外の法人で、別のもの。 */
type OrganizationUnitId = string

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  scope:
    | { kind: "company" }
    | { kind: "organization"; organization_id: OrganizationUnitId }
    | { kind: "employee"; employee_id: string }
  starts_on: string
  ends_on: string
  amount_yen: number
  owner_id: string
  objective: { id: string; revision: number } | null
  visibility: { viewer_ids: string[] }
  action: "register" | "amend" | "cancel"
  reason?: string | undefined
}>

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

/** 社内の部署の識別子。 */
const organizationUnitId = id

const revision = z.number().int().min(1).max(2147483647)

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 円の整数。浮動小数点の端数を持たない。 */
const yen = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 一つの目標に指定できる閲覧者の上限。 */
const MAX_TARGET_VIEWERS = 50

/**
 * 目標の対象。会社全体、組織、担当者の従業員のどれか。登録した後は変えない。組織と担当者は Company の公開操作で
 * 今日の状態を確かめる。
 */
const scope = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("company") }),
  z.strictObject({ kind: z.literal("organization"), organization_id: organizationUnitId }),
  z.strictObject({ kind: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
])

const schema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    title: z.string().trim().min(1).max(200),
    scope,
    /** 期間の始まりの日と終わりの日。どちらの日も含む。登録した後は変えない。 */
    starts_on: date,
    ends_on: date,
    /** 期間の受注額の目標。円の整数。 */
    amount_yen: yen,
    /** 責任者の従業員。 */
    owner_id: z.string().regex(/^\S{1,128}$/),
    /** 結び付ける会社目標の版。保存の前に、目標の公開の照会で閲覧できる有効な目標かを確かめる。 */
    objective: z.strictObject({ id, revision }).nullable().default(null),
    /** 閲覧の範囲。登録した人、責任者、担当者の目標の本人は常に閲覧できる。既定は明示の閲覧者が無い、最も狭い範囲。 */
    visibility: z
      .strictObject({
        viewer_ids: z
          .array(z.string().regex(/^\S{1,128}$/))
          .max(MAX_TARGET_VIEWERS)
          .refine((values) => new Set(values).size === values.length, "duplicate viewer"),
      })
      .default({ viewer_ids: [] }),
    action: z.enum(["register", "amend", "cancel"]),
    reason,
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid target")

/** 営業目標の一つの版。登録、変更、取消を `action` で区別する。 */
export class TargetChangeValue {
  readonly id
  readonly expected_revision
  readonly title
  readonly scope
  readonly starts_on
  readonly ends_on
  readonly amount_yen
  readonly owner_id
  readonly objective
  readonly visibility
  readonly action
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.scope = value.scope
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.amount_yen = value.amount_yen
    this.owner_id = value.owner_id
    this.objective = value.objective
    this.visibility = value.visibility
    this.action = value.action
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: TargetChangeValue) {
    return sameJson(this, other)
  }

  /** 内容が同じか。変更の種類、理由、版の番号は比べない。取消が内容を変えていないことを確かめる。 */
  hasSameContent(other: TargetChangeValue) {
    const kinds = ["action", "reason", "expected_revision"] as const

    return sameJson(omitKeys(this, kinds), omitKeys(other, kinds))
  }
}
