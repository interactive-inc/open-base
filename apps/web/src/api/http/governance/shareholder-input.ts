import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

/** 閲覧と謄写の請求の状態。 */
export const shareholderInspectionStatusSchema = z.enum(["received", "complied", "refused"])

/**
 * 株式の種類の版。名前と、その種類の発行済みの株式の総数を、有効日とともに会社の設定として持つ。有効日は前の版より
 * 前にしない。種類株式を発行しない会社も、普通株式を一つの種類として登録する。
 */
export const shareClassInputSchema = z.strictObject({
  id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  name: shareholderFieldsRules.text(100),
  /** 有効日の時点で、その種類の発行済みの株式の総数。異動の後の持株の合計と一致させる。 */
  issued_shares: z.number().int().min(0).max(shareholderFieldsRules.MAX_SHARES),
  effective_on: shareholderFieldsRules.date,
  reason: shareholderFieldsRules.text(1000),
})

/**
 * 株主名簿の記載。氏名か名称と住所は名簿に書いたとおりに受け取ったまま残す。区分は最初の版から変えず、有効日は前の版
 * より前にしない。社外の人物や組織、従業員とは自動で結び付けず、結び付けは別の記録で人が残す。
 */
export const shareholderInputSchema = z.strictObject({
  id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  /** 株主の区分。個人と法人。個人の氏名と住所は個人の株主の情報を読む権限が無い人には返さない。 */
  kind: z.enum(["individual", "corporation"]),
  /** 株主の氏名か名称。名簿に書いたとおり。 */
  name: shareholderFieldsRules.asGiven(300),
  /** 株主の住所。名簿に書いたとおり。 */
  address: shareholderFieldsRules.asGiven(500),
  effective_on: shareholderFieldsRules.date,
  reason: shareholderFieldsRules.text(1000),
})

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。人が本人のセッションで、確かめた根拠と
 * ともに残す。結び付けても名簿の記載の値は変えない。`subject` を null にする版は結び付けを外す。
 */
export const shareholderLinkInputSchema = z.strictObject({
  shareholder_id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  subject: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: shareholderFieldsRules.id }),
      z.strictObject({
        type: z.literal("organization"),
        organization_id: shareholderFieldsRules.id,
      }),
    ])
    .nullable(),
  /** 結び付けの根拠の種類。書類、面談、電話、本人の申告、法人番号、その他。 */
  evidence: z.enum(["document", "meeting", "call", "self_declared", "corporate_number", "other"]),
  /** 根拠の説明。確かめた書類の名前、確かめた日など。 */
  evidence_note: shareholderFieldsRules.text(500),
  reason: shareholderFieldsRules.text(1000),
})

/**
 * 株主名簿の閲覧と謄写の請求の版。請求者の区分と名前、請求の種類、明らかにした理由、受け付けた日は最初の版から変え
 * ない。応じたか拒んだかは対応した日とともに記録し、拒んだときは125条3項の事由を一つ選ぶ。対応した人は記録した人の
 * アカウントで持つ。拒むかどうかは人が判断し、この基盤は判定しない。
 */
export const shareholderInspectionInputSchema = z
  .strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: shareholderFieldsRules.revision,
    requester: z.strictObject({
      /** 閲覧と謄写の請求をした人の区分。株主、債権者、その他（親会社社員など）。 */
      type: z.enum(["shareholder", "creditor", "other"]),
      /** 請求者の氏名か名称。受け取ったまま残し、株主の記載とは結び付けない。 */
      name: shareholderFieldsRules.asGiven(300),
    }),
    /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
    kinds: shareholderFieldsRules.distinct(z.enum(["inspection", "copy"]), 1, 2),
    /** 請求者が明らかにした理由。 */
    stated_reason: shareholderFieldsRules.text(3000),
    received_on: shareholderFieldsRules.date,
    /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
    status: shareholderInspectionStatusSchema,
    responded_on: shareholderFieldsRules.date.nullable(),
    /**
     * 拒んだ事由。会社法125条3項の各号に限る。
     *
     * - `purpose_other_than_rights` は1号。権利の確保又は行使に関する調査以外の目的。
     * - `obstruction_or_common_interest` は2号。業務の遂行を妨げ、又は株主の共同の利益を害する目的。
     * - `selling_information` は3号。知り得た事実を利益を得て第三者に通報するため。
     * - `sold_information_within_two_years` は4号。過去2年以内に知り得た事実を利益を得て第三者に通報したことがある。
     */
    refusal_reason: z
      .enum([
        "purpose_other_than_rights",
        "obstruction_or_common_interest",
        "selling_information",
        "sold_information_within_two_years",
      ])
      .nullable(),
    note: shareholderFieldsRules.text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has one reason and other states have none",
  )

/** 株券の番号。株券発行会社で、株券を発行した株式だけが持つ。 */
const certificateNumberSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

/**
 * 異動の一行。株主と種類ごとの株式の数の増減。増える行は取得した日を持ち、減る行は持たない。株券の番号は増える行では
 * 受け取った株券、減る行では手放した株券を指す。
 */
const lineSchema = z
  .strictObject({
    shareholder_id: shareholderFieldsRules.id,
    class_id: shareholderFieldsRules.id,
    shares: z
      .number()
      .int()
      .min(-shareholderFieldsRules.MAX_SHARES)
      .max(shareholderFieldsRules.MAX_SHARES)
      .refine((value) => value !== 0, "zero"),
    acquired_on: shareholderFieldsRules.date.nullable(),
    certificate_numbers: shareholderFieldsRules.distinct(certificateNumberSchema, 0, 1000),
  })
  .refine(
    (line) => line.shares > 0 === (line.acquired_on !== null),
    "an increase has the acquired date and a decrease does not",
  )

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、議事録などの書類の名前と所在の説明。 */
const evidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: shareholderFieldsRules.id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: shareholderFieldsRules.text(500) }),
])

/**
 * 譲渡の承認や名義書換の決定など、異動について会社が決めたことの記録。決めた日、決めた機関か人、議事録などの参照を
 * 残すだけで、承認すべきかや書き換えてよいかは判定しない。
 */
const decisionSchema = z.strictObject({
  decided_on: shareholderFieldsRules.date,
  decided_by: shareholderFieldsRules.text(200),
  reference: shareholderFieldsRules.text(500),
})

/**
 * 株式の異動の記録。有効日、行、根拠の書類を持つ。追記だけで版を足さず、誤りは逆の異動を足して直す。有効日は記録
 * 済みの異動の有効日より前にしない。保存すると、どの株主の持株も負にならず、触れた種類の持株の合計が有効日の発行済み
 * の総数と一致することを確かめる。
 */
export const shareholderMovementInputSchema = z
  .strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: z.literal(0),
    /**
     * 異動の種類。譲渡（transfer）、発行（issuance）、消却（cancellation）、分割（split）、併合（consolidation）、
     * その他（other）。
     */
    kind: z.enum(["transfer", "issuance", "cancellation", "split", "consolidation", "other"]),
    effective_on: shareholderFieldsRules.date,
    lines: z.array(lineSchema).min(1).max(1000),
    evidence: shareholderFieldsRules.distinct(evidenceSchema, 1, 20),
    decision: decisionSchema.nullable(),
    note: shareholderFieldsRules.text(1000).nullable(),
  })
  .refine(
    (movement) =>
      new Set(movement.lines.map((line) => `${line.shareholder_id}:${line.class_id}`)).size ===
      movement.lines.length,
    "one line per shareholder and class",
  )
  .refine(
    (movement) => movement.lines.every((line) => (line.acquired_on ?? "") <= movement.effective_on),
    "the acquired date is not after the effective date",
  )
