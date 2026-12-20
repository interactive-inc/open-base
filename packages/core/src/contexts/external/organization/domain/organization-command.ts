import { z } from "zod"
import { isCorporateNumber } from "@open-base/core/external/organization/domain/values/corporate-number.value"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 一つの組織に置ける部署の上限。部署の木の検査は組織の全部署を一度に読む。 */
export const MAX_ORGANIZATION_DEPARTMENTS = 500
/** 一つの部署に置ける期間の上限。 */
export const MAX_DEPARTMENT_PERIODS = 100
/** メモの本文の上限の文字数。 */
export const MAX_NOTE_BODY = 10000
/** 一つの組織が持てる別名の上限。 */
export const MAX_ORGANIZATION_ALIASES = 20

const aliases = z
  .array(name)
  .max(MAX_ORGANIZATION_ALIASES)
  .refine((items) => new Set(items).size === items.length, "duplicate aliases")

/**
 * 社外の法人か団体の版。法人番号は任意で、13桁で検査用数字が合うものだけを受け付ける。別の組織が使っている
 * 法人番号は持てない。外部リンクは別のシステムで同じ組織を指す種類と ID の組で、別の組織の最新の版が持つ外部リンクは
 * 持てない。外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びを渡すとすべて外す。同名や別名の一致だけで
 * 組織を統合しない。
 */
export const organizationCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  aliases,
  links: externalLinksSchema.optional(),
  corporate_number: z.string().refine(isCorporateNumber, "invalid corporate number").nullable(),
  status: z.enum(["active", "inactive"]),
  reason,
})
export type OrganizationCommand = z.infer<typeof organizationCommandSchema>

/**
 * 部署の一つの期間。開始日を含み、終了日を含まない。終了日が null なら続いている。名称と親の部署は期間ごとに持ち、
 * 改称と親の付け替えは新しい期間で表す。親の無い期間は組織の直下にある。
 */
export const departmentPeriodSchema = z.strictObject({
  starts_on: date,
  ends_on: date.nullable(),
  name,
  parent_id: id.nullable(),
})
export type DepartmentPeriod = z.infer<typeof departmentPeriodSchema>

/** 部署の終わり方。廃止（closed）か、別の部署への統合（merged）。最後の期間の終了日で終わる。 */
export const departmentEndingSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("closed") }),
  z.strictObject({ type: z.literal("merged"), into_id: id }),
])
export type DepartmentEnding = z.infer<typeof departmentEndingSchema>

/** 期間が日付の順に隙間なく続き、最後の期間だけが終了日を省け、終わり方が最後の終了日と対応するか。 */
export function isWellFormedDepartment(value: {
  id: string
  periods: readonly DepartmentPeriod[]
  ending: DepartmentEnding | null
}) {
  const { periods, ending } = value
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
export const departmentCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    organization_id: id,
    periods: z.array(departmentPeriodSchema).min(1).max(MAX_DEPARTMENT_PERIODS),
    ending: departmentEndingSchema.nullable(),
    reason,
  })
  .refine(isWellFormedDepartment, "invalid department periods")
export type DepartmentCommand = z.infer<typeof departmentCommandSchema>

/**
 * 社外の組織か、その中の部署へのメモ。対象は最初の版から変えない。取り下げ（retracted）たメモには版を足さない。
 * 本文は監査に含めない。
 */
export const organizationNoteCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  organization_id: id,
  department_id: id.nullable(),
  body: z.string().trim().min(1).max(MAX_NOTE_BODY),
  status: z.enum(["active", "retracted"]),
  reason,
})
export type OrganizationNoteCommand = z.infer<typeof organizationNoteCommandSchema>

/**
 * 外部リンクで組織を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ組織があれば、足りない外部リンク
 * と、渡した名称を含む別名を足す。名称、法人番号、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、
 * 名称や別名の一致では照合しない。
 */
export const organizationRegistrationSchema = z.strictObject({
  name,
  aliases: aliases.default([]),
  links: externalLinksSchema.min(1),
  reason,
})
export type OrganizationRegistration = z.infer<typeof organizationRegistrationSchema>
