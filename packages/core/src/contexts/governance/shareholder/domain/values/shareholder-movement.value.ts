import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

export type ShareholderMovementKind =
  (typeof ShareholderMovementValue.SHAREHOLDER_MOVEMENT_KINDS)[number]

export type ShareholderMovementLine = z.infer<
  typeof ShareholderMovementValue.shareholderMovementLineSchema
>

export type ShareholderMovementCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: 0
  kind: "other" | "split" | "transfer" | "issuance" | "cancellation" | "consolidation"
  effective_on: string
  lines: {
    shareholder_id: string
    class_id: string
    shares: number
    acquired_on: string | null
    certificate_numbers: string[]
  }[]
  evidence: (
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "document"; description: string }
  )[]
  decision: { decided_on: string; decided_by: string; reference: string } | null
  note: string | null
}>

export class ShareholderMovementValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly effective_on
  readonly lines
  readonly evidence
  readonly decision
  readonly note

  constructor(props: Props) {
    const value = ShareholderMovementValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.effective_on = value.effective_on
    this.lines = value.lines
    this.evidence = value.evidence
    this.decision = value.decision
    this.note = value.note
    Object.freeze(this)
  }

  /**
   * 異動の種類。譲渡（transfer）、発行（issuance）、消却（cancellation）、分割（split）、併合（consolidation）、
   * その他（other）。
   */
  static readonly SHAREHOLDER_MOVEMENT_KINDS = [
    "transfer",
    "issuance",
    "cancellation",
    "split",
    "consolidation",
    "other",
  ] as const

  /** 株券の番号。株券発行会社で、株券を発行した株式だけが持つ。 */
  private static readonly certificateNumber = z
    .string()
    .regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

  /**
   * 異動の一行。株主と種類ごとの株式の数の増減。増える行は取得した日を持ち、減る行は持たない。株券の番号は増える行では
   * 受け取った株券、減る行では手放した株券を指す。
   */
  static readonly shareholderMovementLineSchema = z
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
      certificate_numbers: shareholderFieldsRules.distinct(
        ShareholderMovementValue.certificateNumber,
        0,
        1000,
      ),
    })
    .refine(
      (line) => line.shares > 0 === (line.acquired_on !== null),
      "an increase has the acquired date and a decrease does not",
    )

  /** 根拠の書類。Systemの添付の識別子と内容のハッシュか、議事録などの書類の名前と所在の説明。 */
  static readonly shareholderEvidenceSchema = z.discriminatedUnion("type", [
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
  static readonly shareholderMovementDecisionSchema = z.strictObject({
    decided_on: shareholderFieldsRules.date,
    decided_by: shareholderFieldsRules.text(200),
    reference: shareholderFieldsRules.text(500),
  })

  /**
   * 株式の異動の記録。有効日、行、根拠の書類を持つ。追記だけで版を足さず、誤りは逆の異動を足して直す。有効日は記録
   * 済みの異動の有効日より前にしない。保存すると、どの株主の持株も負にならず、触れた種類の持株の合計が有効日の発行済み
   * の総数と一致することを確かめる。
   */
  static readonly schema = z
    .strictObject({
      id: shareholderFieldsRules.id,
      expected_revision: z.literal(0),
      kind: z.enum(ShareholderMovementValue.SHAREHOLDER_MOVEMENT_KINDS),
      effective_on: shareholderFieldsRules.date,
      lines: z.array(ShareholderMovementValue.shareholderMovementLineSchema).min(1).max(1000),
      evidence: shareholderFieldsRules.distinct(
        ShareholderMovementValue.shareholderEvidenceSchema,
        1,
        20,
      ),
      decision: ShareholderMovementValue.shareholderMovementDecisionSchema.nullable(),
      note: shareholderFieldsRules.text(1000).nullable(),
    })
    .refine(
      (movement) =>
        new Set(movement.lines.map((line) => `${line.shareholder_id}:${line.class_id}`)).size ===
        movement.lines.length,
      "one line per shareholder and class",
    )
    .refine(
      (movement) =>
        movement.lines.every((line) => (line.acquired_on ?? "") <= movement.effective_on),
      "the acquired date is not after the effective date",
    )
}
