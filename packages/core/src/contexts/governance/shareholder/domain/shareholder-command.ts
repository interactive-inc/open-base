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
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 株式の数の上限。JSONの整数として誤差なく扱える範囲に収める。 */
export const MAX_SHARES = 1_000_000_000_000

/**
 * 株式の種類の版。名前と、その種類の発行済みの株式の総数を、有効日とともに会社の設定として持つ。有効日は前の版より
 * 前にしない。種類株式を発行しない会社も、普通株式を一つの種類として登録する。
 */
export const shareClassCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(100),
  /** 有効日の時点で、その種類の発行済みの株式の総数。異動の後の持株の合計と一致させる。 */
  issued_shares: z.number().int().min(0).max(MAX_SHARES),
  effective_on: date,
  reason: text(1000),
})
export type ShareClassCommand = z.infer<typeof shareClassCommandSchema>

/** 株主の区分。個人と法人。個人の氏名と住所は個人の株主の情報を読む権限が無い人には返さない。 */
export const SHAREHOLDER_KINDS = ["individual", "corporation"] as const
export type ShareholderKind = (typeof SHAREHOLDER_KINDS)[number]

/**
 * 株主名簿の記載。氏名か名称と住所は名簿に書いたとおりに受け取ったまま残す。区分は最初の版から変えず、有効日は前の版
 * より前にしない。社外の人物や組織、従業員とは自動で結び付けず、結び付けは別の記録で人が残す。
 */
export const shareholderCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  kind: z.enum(SHAREHOLDER_KINDS),
  /** 株主の氏名か名称。名簿に書いたとおり。 */
  name: asGiven(300),
  /** 株主の住所。名簿に書いたとおり。 */
  address: asGiven(500),
  effective_on: date,
  reason: text(1000),
})
export type ShareholderCommand = z.infer<typeof shareholderCommandSchema>

/** 結び付けの根拠の種類。書類、面談、電話、本人の申告、法人番号、その他。 */
export const SHAREHOLDER_LINK_EVIDENCE = [
  "document",
  "meeting",
  "call",
  "self_declared",
  "corporate_number",
  "other",
] as const

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。記録の識別子は株主の識別子。人が本人のセッションで、確かめた根拠と
 * ともに残す。結び付けても名簿の記載の値は変えない。`subject` を null にする版は結び付けを外す。
 */
export const shareholderLinkCommandSchema = z.strictObject({
  shareholder_id: id,
  expected_revision: revision,
  subject: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("organization"), organization_id: id }),
    ])
    .nullable(),
  evidence: z.enum(SHAREHOLDER_LINK_EVIDENCE),
  /** 根拠の説明。確かめた書類の名前、確かめた日など。 */
  evidence_note: text(500),
  reason: text(1000),
})
export type ShareholderLinkCommand = z.infer<typeof shareholderLinkCommandSchema>

/**
 * 異動の種類。譲渡（transfer）、発行（issuance）、消却（cancellation）、分割（split）、併合（consolidation）、
 * その他（other）。
 */
export const SHAREHOLDER_MOVEMENT_KINDS = [
  "transfer",
  "issuance",
  "cancellation",
  "split",
  "consolidation",
  "other",
] as const
export type ShareholderMovementKind = (typeof SHAREHOLDER_MOVEMENT_KINDS)[number]

/** 株券の番号。株券発行会社で、株券を発行した株式だけが持つ。 */
const certificateNumber = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

/**
 * 異動の一行。株主と種類ごとの株式の数の増減。増える行は取得した日を持ち、減る行は持たない。株券の番号は増える行では
 * 受け取った株券、減る行では手放した株券を指す。
 */
export const shareholderMovementLineSchema = z
  .strictObject({
    shareholder_id: id,
    class_id: id,
    shares: z
      .number()
      .int()
      .min(-MAX_SHARES)
      .max(MAX_SHARES)
      .refine((value) => value !== 0, "zero"),
    acquired_on: date.nullable(),
    certificate_numbers: distinct(certificateNumber, 0, 1000),
  })
  .refine(
    (line) => line.shares > 0 === (line.acquired_on !== null),
    "an increase has the acquired date and a decrease does not",
  )
export type ShareholderMovementLine = z.infer<typeof shareholderMovementLineSchema>

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、議事録などの書類の名前と所在の説明。 */
export const shareholderEvidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: text(500) }),
])

/**
 * 譲渡の承認や名義書換の決定など、異動について会社が決めたことの記録。決めた日、決めた機関か人、議事録などの参照を
 * 残すだけで、承認すべきかや書き換えてよいかは判定しない。
 */
export const shareholderMovementDecisionSchema = z.strictObject({
  decided_on: date,
  decided_by: text(200),
  reference: text(500),
})

/**
 * 株式の異動の記録。有効日、行、根拠の書類を持つ。追記だけで版を足さず、誤りは逆の異動を足して直す。有効日は記録
 * 済みの異動の有効日より前にしない。保存すると、どの株主の持株も負にならず、触れた種類の持株の合計が有効日の発行済み
 * の総数と一致することを確かめる。
 */
export const shareholderMovementCommandSchema = z
  .strictObject({
    id,
    expected_revision: z.literal(0),
    kind: z.enum(SHAREHOLDER_MOVEMENT_KINDS),
    effective_on: date,
    lines: z.array(shareholderMovementLineSchema).min(1).max(1000),
    evidence: distinct(shareholderEvidenceSchema, 1, 20),
    decision: shareholderMovementDecisionSchema.nullable(),
    note: text(1000).nullable(),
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
export type ShareholderMovementCommand = z.infer<typeof shareholderMovementCommandSchema>

/** 閲覧と謄写の請求をした人の区分。株主、債権者、その他（親会社社員など）。 */
export const SHAREHOLDER_REQUESTER_TYPES = ["shareholder", "creditor", "other"] as const

/** 請求の種類。閲覧（inspection）と謄写（copy）。 */
export const SHAREHOLDER_INSPECTION_KINDS = ["inspection", "copy"] as const

/** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
export const SHAREHOLDER_INSPECTION_STATUSES = ["received", "complied", "refused"] as const
export type ShareholderInspectionStatus = (typeof SHAREHOLDER_INSPECTION_STATUSES)[number]

/**
 * 拒んだ事由。会社法125条3項の各号に限る。
 *
 * - `purpose_other_than_rights` は1号。権利の確保又は行使に関する調査以外の目的。
 * - `obstruction_or_common_interest` は2号。業務の遂行を妨げ、又は株主の共同の利益を害する目的。
 * - `selling_information` は3号。知り得た事実を利益を得て第三者に通報するため。
 * - `sold_information_within_two_years` は4号。過去2年以内に知り得た事実を利益を得て第三者に通報したことがある。
 */
export const SHAREHOLDER_REFUSAL_REASONS = [
  "purpose_other_than_rights",
  "obstruction_or_common_interest",
  "selling_information",
  "sold_information_within_two_years",
] as const

/**
 * 株主名簿の閲覧と謄写の請求の版。請求者の区分と名前、請求の種類、明らかにした理由、受け付けた日は最初の版から変え
 * ない。応じたか拒んだかは対応した日とともに記録し、拒んだときは125条3項の事由を一つ選ぶ。対応した人は記録した人の
 * アカウントで持つ。拒むかどうかは人が判断し、この基盤は判定しない。
 */
export const shareholderInspectionCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    requester: z.strictObject({
      type: z.enum(SHAREHOLDER_REQUESTER_TYPES),
      /** 請求者の氏名か名称。受け取ったまま残し、株主の記載とは結び付けない。 */
      name: asGiven(300),
    }),
    kinds: distinct(z.enum(SHAREHOLDER_INSPECTION_KINDS), 1, 2),
    /** 請求者が明らかにした理由。 */
    stated_reason: text(3000),
    received_on: date,
    status: z.enum(SHAREHOLDER_INSPECTION_STATUSES),
    responded_on: date.nullable(),
    refusal_reason: z.enum(SHAREHOLDER_REFUSAL_REASONS).nullable(),
    note: text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has one reason and other states have none",
  )
export type ShareholderInspectionCommand = z.infer<typeof shareholderInspectionCommandSchema>
