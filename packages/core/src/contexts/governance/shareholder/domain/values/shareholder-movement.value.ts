import { z } from "zod"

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

/**
 * 株式の異動の記録。有効日、行、根拠の書類を持つ。追記だけで版を足さず、誤りは逆の異動を足して直す。有効日は記録
 * 済みの異動の有効日より前にしない。保存すると、どの株主の持株も負にならず、触れた種類の持株の合計が有効日の発行済み
 * の総数と一致することを確かめる。
 */
export class ShareholderMovementValue {
  /** 株式の数の上限。JSONの整数として誤差なく扱える範囲に収める。 */
  private static readonly MAX_SHARES = 1_000_000_000_000

  /** 株券の番号。株券発行会社で、株券を発行した株式だけが持つ。 */
  private static readonly certificateNumberSchema = z
    .string()
    .regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

  /**
   * 異動の一行。株主と種類ごとの株式の数の増減。増える行は取得した日を持ち、減る行は持たない。株券の番号は増える行では
   * 受け取った株券、減る行では手放した株券を指す。
   */
  private static readonly lineSchema = z
    .strictObject({
      shareholder_id: z.uuid().lowercase(),
      class_id: z.uuid().lowercase(),
      shares: z
        .number()
        .int()
        .min(-ShareholderMovementValue.MAX_SHARES)
        .max(ShareholderMovementValue.MAX_SHARES)
        .refine((value) => value !== 0, "zero"),
      acquired_on: z.iso
        .date()
        .refine((value) => value >= "1900-01-01", "date out of range")
        .nullable(),
      certificate_numbers: z
        .array(ShareholderMovementValue.certificateNumberSchema)
        .min(0)
        .max(1000)
        .refine(
          (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
          "duplicate",
        ),
    })
    .refine(
      (line) => line.shares > 0 === (line.acquired_on !== null),
      "an increase has the acquired date and a decrease does not",
    )

  /** 根拠の書類。Systemの添付の識別子と内容のハッシュか、議事録などの書類の名前と所在の説明。 */
  private static readonly evidenceSchema = z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: z.uuid().lowercase(),
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("document"), description: z.string().trim().min(1).max(500) }),
  ])

  /**
   * 譲渡の承認や名義書換の決定など、異動について会社が決めたことの記録。決めた日、決めた機関か人、議事録などの参照を
   * 残すだけで、承認すべきかや書き換えてよいかは判定しない。
   */
  private static readonly decisionSchema = z.strictObject({
    decided_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    decided_by: z.string().trim().min(1).max(200),
    reference: z.string().trim().min(1).max(500),
  })

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.literal(0),
      /**
       * 異動の種類。譲渡（transfer）、発行（issuance）、消却（cancellation）、分割（split）、併合（consolidation）、
       * その他（other）。
       */
      kind: z.enum(["transfer", "issuance", "cancellation", "split", "consolidation", "other"]),
      effective_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
      lines: z.array(ShareholderMovementValue.lineSchema).min(1).max(1000),
      evidence: z
        .array(ShareholderMovementValue.evidenceSchema)
        .min(1)
        .max(20)
        .refine(
          (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
          "duplicate",
        ),
      decision: ShareholderMovementValue.decisionSchema.nullable(),
      note: z.string().trim().min(1).max(1000).nullable(),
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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 動かす株式の種類。 */
  get classIds() {
    return new Set(this.lines.map((line) => line.class_id))
  }

  /** 異動の種類に合う行か。株式の数の増減の向きと、種類の数を確かめる。 */
  hasLinesOfKind() {
    const isIncreaseOnly = this.lines.every((line) => line.shares > 0)
    const isDecreaseOnly = this.lines.every((line) => line.shares < 0)

    switch (this.kind) {
      case "transfer":
        return (
          !isIncreaseOnly &&
          !isDecreaseOnly &&
          [...this.classIds].every((classId) => this.changeOf(classId) === 0)
        )
      case "issuance":
        return isIncreaseOnly
      case "cancellation":
        return isDecreaseOnly
      case "split":
        return isIncreaseOnly && this.classIds.size === 1
      case "consolidation":
        return isDecreaseOnly && this.classIds.size === 1
      case "other":
        return true
    }
  }

  /** 一つの種類の増減の合計。譲渡では、手放した数と受け取った数が釣り合う。 */
  private changeOf(classId: string) {
    return this.lines
      .filter((line) => line.class_id === classId)
      .reduce((sum, line) => sum + line.shares, 0)
  }
}
