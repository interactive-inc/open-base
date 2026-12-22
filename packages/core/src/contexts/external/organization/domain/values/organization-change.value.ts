import { z } from "zod"
import { corporateNumberRules } from "@open-base/core/external/organization/lib/corporate-number-rules"
import {
  externalLinksSchema,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

export type DepartmentPeriod = z.infer<typeof OrganizationChangeValue.departmentPeriodSchema>
type DepartmentEnding = z.infer<typeof OrganizationChangeValue.departmentEndingSchema>
export type DepartmentCommand = z.infer<typeof OrganizationChangeValue.departmentCommandSchema>
export type OrganizationNoteCommand = z.infer<
  typeof OrganizationChangeValue.organizationNoteCommandSchema
>

/**
 * 外部リンクで組織を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ組織があれば、足りない外部リンク
 * と、渡した名称を含む別名を足す。名称、法人番号、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、
 * 名称や別名の一致では照合しない。
 */
export type OrganizationRegistration = Readonly<{
  name: string
  aliases: string[]
  links: ExternalLink[]
  reason?: string
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  aliases: string[]
  corporate_number: string | null
  status: "active" | "inactive"
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
}>

export class OrganizationChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly aliases
  readonly corporate_number
  readonly status
  declare readonly links?: Props["links"]
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = OrganizationChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.aliases = value.aliases
    this.corporate_number = value.corporate_number
    this.status = value.status

    if (value.links !== undefined) {
      this.links = value.links
    }

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly name = z.string().trim().min(1).max(200)

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** 理由。省ける。書いたときは版に残す。 */
  private static readonly reason = z.string().trim().min(1).max(3000).optional()

  /** 一つの組織に置ける部署の上限。部署の木の検査は組織の全部署を一度に読む。 */
  static readonly MAX_ORGANIZATION_DEPARTMENTS = 500

  /** 一つの部署に置ける期間の上限。 */
  static readonly MAX_DEPARTMENT_PERIODS = 100

  /** メモの本文の上限の文字数。 */
  static readonly MAX_NOTE_BODY = 10000

  /** 一つの組織が持てる別名の上限。 */
  static readonly MAX_ORGANIZATION_ALIASES = 20

  private static readonly aliases = z
    .array(OrganizationChangeValue.name)
    .max(OrganizationChangeValue.MAX_ORGANIZATION_ALIASES)
    .refine((items) => new Set(items).size === items.length, "duplicate aliases")

  /**
   * 社外の法人か団体の版。法人番号は任意で、13桁で検査用数字が合うものだけを受け付ける。別の組織が使っている
   * 法人番号は持てない。外部リンクは別のシステムで同じ組織を指す種類と ID の組で、別の組織の最新の版が持つ外部リンクは
   * 持てない。外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。同名や別名の一致だけで
   * 組織を統合しない。
   */
  static readonly schema = z.strictObject({
    id: OrganizationChangeValue.id,
    expected_revision: OrganizationChangeValue.revision,
    name: OrganizationChangeValue.name,
    aliases: OrganizationChangeValue.aliases,
    links: externalLinksSchema.optional(),
    corporate_number: z
      .string()
      .refine(corporateNumberRules.isCorporateNumber, "invalid corporate number")
      .nullable(),
    status: z.enum(["active", "inactive"]),
    reason: OrganizationChangeValue.reason,
  })

  /**
   * 部署の一つの期間。開始日を含み、終了日を含まない。終了日が null なら続いている。名称と親の部署は期間ごとに持ち、
   * 改称と親の付け替えは新しい期間で表す。親の無い期間は組織の直下にある。
   */
  static readonly departmentPeriodSchema = z.strictObject({
    starts_on: OrganizationChangeValue.date,
    ends_on: OrganizationChangeValue.date.nullable(),
    name: OrganizationChangeValue.name,
    parent_id: OrganizationChangeValue.id.nullable(),
  })

  /** 部署の終わり方。廃止（closed）か、別の部署への統合（merged）。最後の期間の終了日で終わる。 */
  static readonly departmentEndingSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("closed") }),
    z.strictObject({ type: z.literal("merged"), into_id: OrganizationChangeValue.id }),
  ])

  /** 期間が日付の順に隙間なく続き、最後の期間だけが終了日を省け、終わり方が最後の終了日と対応するか。 */
  static isWellFormedDepartment(
    this: void,
    value: {
      id: string
      periods: readonly DepartmentPeriod[]
      ending: DepartmentEnding | null
    },
  ) {
    const periods = value.periods
    const ending = value.ending
    const last = periods.at(-1)

    return (
      last !== undefined &&
      periods.every(
        (period, index) =>
          (period.ends_on === null
            ? index === periods.length - 1
            : period.starts_on < period.ends_on) &&
          (index === 0 || periods[index - 1]!.ends_on === period.starts_on) &&
          period.parent_id !== value.id,
      ) &&
      (ending === null) === (last.ends_on === null) &&
      (ending?.type !== "merged" || ending.into_id !== value.id)
    )
  }

  /**
   * 社外の組織の中の部署の版。期間を並べ、改称、親の付け替え、統合、廃止を期間の区切りで表す。組織は最初の版から
   * 変えない。親の部署と統合先は同じ組織の部署に限る。
   */
  static readonly departmentCommandSchema = z
    .strictObject({
      id: OrganizationChangeValue.id,
      expected_revision: OrganizationChangeValue.revision,
      organization_id: OrganizationChangeValue.id,
      periods: z
        .array(OrganizationChangeValue.departmentPeriodSchema)
        .min(1)
        .max(OrganizationChangeValue.MAX_DEPARTMENT_PERIODS),
      ending: OrganizationChangeValue.departmentEndingSchema.nullable(),
      reason: OrganizationChangeValue.reason,
    })
    .refine(OrganizationChangeValue.isWellFormedDepartment, "invalid department periods")

  /**
   * 社外の組織か、その中の部署へのメモ。対象は最初の版から変えない。取り下げ（retracted）たメモには版を足さない。
   * 本文は監査に含めない。
   */
  static readonly organizationNoteCommandSchema = z.strictObject({
    id: OrganizationChangeValue.id,
    expected_revision: OrganizationChangeValue.revision,
    organization_id: OrganizationChangeValue.id,
    department_id: OrganizationChangeValue.id.nullable(),
    body: z.string().trim().min(1).max(OrganizationChangeValue.MAX_NOTE_BODY),
    status: z.enum(["active", "retracted"]),
    reason: OrganizationChangeValue.reason,
  })
}
