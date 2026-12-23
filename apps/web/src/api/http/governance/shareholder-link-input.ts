import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。人が本人のセッションで、確かめた根拠と
 * ともに残す。結び付けても名簿の記載の値は変えない。`subject` を null にする版は結び付けを外す。
 */
export const shareholderLinkInputSchema = z.strictObject({
  shareholder_id: id,
  expected_revision: revision,
  subject: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({
        type: z.literal("organization"),
        organization_id: id,
      }),
    ])
    .nullable(),
  /** 結び付けの根拠の種類。書類、面談、電話、本人の申告、法人番号、その他。 */
  evidence: z.enum(["document", "meeting", "call", "self_declared", "corporate_number", "other"]),
  /** 根拠の説明。確かめた書類の名前、確かめた日など。 */
  evidence_note: text(500),
  reason: text(1000),
})
