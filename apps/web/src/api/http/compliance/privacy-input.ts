import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import { z } from "zod"

/** 個人情報の請求の一つの版。期限は利用者が決めた日を送る。 */
export const privacyRequestInputSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: privacyFieldsRules.revision,
  kind: z.enum([
    "disclosure",
    "correction",
    "suspension",
    "erasure",
    "third_party_stop",
    "provision_record_disclosure",
  ]),
  requester: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: privacyFieldsRules.asGiven(200),
      contact: privacyFieldsRules.asGiven(500).nullable(),
    }),
  ]),
  agent: z
    .strictObject({
      kind: z.enum(["legal_representative", "delegated_agent"]),
      name: privacyFieldsRules.asGiven(200),
      authority_evidence: z.enum([
        "family_register",
        "guardianship_registration",
        "power_of_attorney",
        "other",
      ]),
    })
    .nullable(),
  scope: z.strictObject({
    description: privacyFieldsRules.text(3000),
    categories: privacyFieldsRules.distinct(
      z.enum([
        "identity",
        "contact",
        "employment",
        "inquiry",
        "transaction",
        "provision_record",
        "other",
      ]),
      7,
    ),
  }),
  received_at: z.iso.datetime({ offset: true }),
  due_on: privacyFieldsRules.date.nullable(),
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
      non_compliance_reason: privacyFieldsRules.text(3000),
    })
    .nullable(),
  /** 終えた版で、本人に伝えた内容の要約と、応じなかった理由と、承認の番号を持つ。 */
  response: z
    .strictObject({
      summary: privacyFieldsRules.text(3000),
      non_compliance_reason: privacyFieldsRules.text(3000).nullable(),
      application_number: z.number().int().positive().max(2147483647).nullable(),
    })
    .nullable(),
  reason: privacyFieldsRules.reason,
})

/** 本人確認の記録。人が確かめた結果を送る。 */
export const privacyVerificationInputSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: z.literal(0),
  request_id: privacyFieldsRules.id,
  subject: z.enum(["requester", "agent"]),
  method: z.enum([
    "in_person_document",
    "mailed_document",
    "registered_account",
    "registered_phone_callback",
    "other",
  ]),
  result: z.enum(["verified", "failed"]),
  verified_at: z.iso.datetime({ offset: true }),
  note: privacyFieldsRules.text(1000).nullable(),
})

/** 第三者提供か受領の記録の一つの版。保存の期限は受け取らず、サーバーが計算する。 */
export const privacyProvisionInputSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: privacyFieldsRules.revision,
  direction: z.enum(["provided", "received"]),
  counterparty: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("organization"), organization_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("text"),
      name: privacyFieldsRules.asGiven(200),
      address: privacyFieldsRules.asGiven(500).nullable(),
    }),
  ]),
  /** 相手が法人のときの代表者の氏名。 */
  counterparty_representative: privacyFieldsRules.asGiven(200).nullable(),
  /** 相手の所在国。ISO 3166-1 の2文字。 */
  country: z.string().regex(/^[A-Z]{2}$/u),
  subjects: privacyFieldsRules.distinct(
    z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
      z.strictObject({ type: z.literal("employee"), employee_id: privacyFieldsRules.id }),
      z.strictObject({ type: z.literal("text"), description: privacyFieldsRules.asGiven(500) }),
    ]),
    100,
  ),
  data_items: privacyFieldsRules.distinct(privacyFieldsRules.text(200), 50),
  legal_basis: z.enum(["consent", "opt_out", "statutory_exception", "other"]),
  recording_method: z.enum(["each", "bulk", "contract"]),
  /** 記録に代えた契約書などの参照。契約書で代えたときだけ持つ。 */
  contract_reference: privacyFieldsRules.text(500).nullable(),
  first_provided_on: privacyFieldsRules.date,
  last_provided_on: privacyFieldsRules.date,
  /** 受領で、提供者が個人データを取得した経緯を確かめた方法と内容。 */
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: privacyFieldsRules.text(3000),
    })
    .nullable(),
  /** オプトアウトによる受領で、提供者の届出が公表されていることを確かめたか。 */
  opt_out_published: z.boolean().nullable(),
  reason: privacyFieldsRules.reason,
})

/** 保有個人データの公表事項の一つの版。 */
export const privacyNoticeInputSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: privacyFieldsRules.revision,
  title: privacyFieldsRules.text(200),
  body: privacyFieldsRules.text(20000),
  published_on: privacyFieldsRules.date.nullable(),
  reason: privacyFieldsRules.reason,
})
