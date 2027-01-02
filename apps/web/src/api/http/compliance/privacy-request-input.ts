import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 個人情報の請求の一つの版。期限は利用者が決めた日を送る。 */
export const privacyRequestInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  kind: z.enum([
    "disclosure",
    "correction",
    "suspension",
    "erasure",
    "third_party_stop",
    "provision_record_disclosure",
  ]),
  requester: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: id }),
    z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
    z.strictObject({
      type: z.literal("unknown"),
      name: asGiven(200),
      contact: asGiven(500).nullable(),
    }),
  ]),
  agent: z
    .strictObject({
      kind: z.enum(["legal_representative", "delegated_agent"]),
      name: asGiven(200),
      authority_evidence: z.enum([
        "family_register",
        "guardianship_registration",
        "power_of_attorney",
        "other",
      ]),
    })
    .nullable(),
  scope: z.strictObject({
    description: text(3000),
    categories: distinct(
      z.enum([
        "identity",
        "contact",
        "employment",
        "inquiry",
        "transaction",
        "provision_record",
        "health",
        "other",
      ]),
      8,
    ),
  }),
  received_at: z.iso.datetime({ offset: true }),
  due_on: date.nullable(),
  status: z.enum([
    "received",
    "verifying",
    "in_progress",
    "responded",
    "partially_responded",
    "refused",
    "withdrawn",
  ]),
  /** 応じない部分を含めて終えるときの案。承認に回す版で書く。 */
  proposal: z
    .strictObject({
      status: z.enum(["refused", "partially_responded"]),
      non_compliance_reason: text(3000),
    })
    .nullable(),
  /** 終えた版で、本人に伝えた内容の要約と、応じなかった理由と、承認の番号を持つ。 */
  response: z
    .strictObject({
      summary: text(3000),
      non_compliance_reason: text(3000).nullable(),
      application_number: z.number().int().positive().max(2147483647).nullable(),
    })
    .nullable(),
  reason: text(3000),
})
