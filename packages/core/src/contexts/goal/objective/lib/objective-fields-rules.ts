import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const revision = z.number().int().min(1).max(2147483647)

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 変えた理由。目標と指標は危険度が低いので省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの目標に指定できる閲覧者の上限。 */
const MAX_OBJECTIVE_VIEWERS = 50

/** 上位の目標をたどれる段数の上限。会社の目標から数えて、この段数を超える組織の目標は作れない。 */
const MAX_OBJECTIVE_DEPTH = 5

/** 指標の値の小数点以下の桁数の上限。 */
const MAX_INDICATOR_SCALE = 6

/**
 * 十進の数を文字列で持つ。整数部は15桁まで、小数部は6桁まで。浮動小数点に変えずに保存し、比べる。
 * 負のゼロは書けない。小数部の桁数は指標の `scale` と一致させる。
 */
const decimalSchema = z
  .string()
  .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
  .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero")

/** 十進の文字列の小数部の桁数。 */
const decimalScale = (value: string) => {
  const dot = value.indexOf(".")
  return dot === -1 ? 0 : value.length - dot - 1
}

/** 期間は始まりの日から終わりの日まで。会社の目標は上位の目標を持たず、目標は自分を上位にできない。 */
const isWellFormedObjective = (value: {
  id: string
  level: "company" | "organization"
  starts_on: string
  ends_on: string
  parent: { id: string } | null
}) =>
  value.starts_on <= value.ends_on &&
  (value.level === "organization" || value.parent === null) &&
  value.parent?.id !== value.id

export const objectiveFieldsRules = Object.freeze({
  date,
  id,
  revision,
  expectedRevision,
  reason,
  unique,
  MAX_OBJECTIVE_VIEWERS,
  MAX_OBJECTIVE_DEPTH,
  MAX_INDICATOR_SCALE,
  decimalSchema,
  decimalScale,
  isWellFormedObjective,
})
