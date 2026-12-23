import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const revision = z.number().int().min(1).max(2147483647)

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 変えた理由。目標と指標は危険度が低いので省ける。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 十進の数の文字列。整数部は15桁まで、小数部は6桁まで。負のゼロは書けない。 */
const decimal = z
  .string()
  .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
  .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero")

/** 実績値の一つの版。記録、訂正、取消を `action` で区別する。 */
export const objectiveMeasurementInputSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  indicator_id: id,
  /** 記録した時点の指標の版。訂正と取消でも変えない。 */
  indicator_revision: revision,
  /** 実績の時点。 */
  measured_on: date,
  value: decimal,
  /** 根拠の参照先。文書の識別子やURLを書く。 */
  evidence: z.string().trim().min(1).max(1000),
  /** 人が入力した値か、取り込んだ値か。取り込んだ値は出所と取り込んだ時点を持つ。 */
  source: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("manual") }),
    z.strictObject({
      kind: z.literal("import"),
      origin: z.string().trim().min(1).max(200),
      retrieved_at: z.iso.datetime(),
    }),
  ]),
  action: z.enum(["record", "correct", "void"]),
  reason,
})
