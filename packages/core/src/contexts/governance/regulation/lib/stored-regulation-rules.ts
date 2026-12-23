import { z } from "zod"
import { regulationContentRules } from "@open-base/core/governance/regulation/lib/regulation-content-rules"

export type RegulationSnapshot = z.infer<typeof schema>

const idSchema = z.uuid().lowercase()

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const limitSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  label: z.string().trim().min(1).max(200),
  value: z.number().int().nonnegative().max(1000000),
  unit: z.enum(["minutes", "hours", "days", "times"]),
})

const documentSchema = z.strictObject({
  attachment_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})

const renewalSchema = z.strictObject({
  owner_employee_id: idSchema,
  notice_days: z.number().int().min(0).max(365),
})

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("established"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/** 最後に確定した版。改定の下書きを足しても、承認を受けて確定するまでこの版が最新の確定の版として残る。 */
const establishedSchema = z.strictObject({
  version: z.number().int().positive(),
  revision: z.number().int().positive(),
  application_number: z.number().int().positive().max(2147483647),
  effective_from: z.iso.date(),
  effective_until: z.iso.date().nullable(),
})

/** 版の変更の種類ごとの状態。 */
const STATUS_OF = { drafted: "draft", established: "established", cancelled: "cancelled" } as const

/** 保存した規程か協定の版。受け取った内容に、状態、下書きした人、確定の版を足したもの。保存済みの行を読むための約束。 */
const schema = z
  .strictObject({
    id: idSchema,
    expected_revision: z.number().int().min(0).max(2147483646),
    kind: z.enum(["work_rules", "rule", "overtime_agreement", "agreement"]),
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(100000),
    effective_from: dateSchema,
    effective_until: dateSchema.nullable(),
    limits: z.array(limitSchema).max(50),
    documents: z.array(documentSchema).max(20),
    renewal: renewalSchema.nullable(),
    amendment_summary: z.string().trim().min(1).max(2000).nullable(),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
    status: z.enum(["draft", "established", "cancelled"]),
    /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
    drafted_by: z.uuid(),
    /** 確定の版の通し番号。確定の版だけが持ち、下書きと取消の版では null。 */
    version: z.number().int().positive().nullable(),
    established: establishedSchema.nullable(),
  })
  .refine(regulationContentRules.isWellFormed, "invalid regulation")
  .refine(
    (value) =>
      value.status === STATUS_OF[value.change.type] &&
      (value.change.type === "established") === (value.version !== null) &&
      (value.change.type !== "established" ||
        (value.established?.revision === value.expected_revision + 1 &&
          value.established.version === value.version &&
          value.established.application_number === value.change.application_number &&
          value.established.effective_from === value.effective_from &&
          value.established.effective_until === value.effective_until)),
    "inconsistent regulation",
  )
export const storedRegulationRules = Object.freeze({ schema, STATUS_OF })
