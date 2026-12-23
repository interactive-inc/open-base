import { z } from "zod"

const id = z.uuid().lowercase()

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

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
const MAX_SHARES = 1_000_000_000_000

/** 株券の番号。株券発行会社で、株券を発行した株式だけが持つ。 */
const certificateNumberSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

/**
 * 異動の一行。株主と種類ごとの株式の数の増減。増える行は取得した日を持ち、減る行は持たない。株券の番号は増える行では
 * 受け取った株券、減る行では手放した株券を指す。
 */
const lineSchema = z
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
    certificate_numbers: distinct(certificateNumberSchema, 0, 1000),
  })
  .refine(
    (line) => line.shares > 0 === (line.acquired_on !== null),
    "an increase has the acquired date and a decrease does not",
  )

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、議事録などの書類の名前と所在の説明。 */
const evidenceSchema = z.discriminatedUnion("type", [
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
const decisionSchema = z.strictObject({
  decided_on: date,
  decided_by: text(200),
  reference: text(500),
})

/**
 * 株式の異動の記録。有効日、行、根拠の書類を持つ。追記だけで版を足さず、誤りは逆の異動を足して直す。有効日は記録
 * 済みの異動の有効日より前にしない。保存すると、どの株主の持株も負にならず、触れた種類の持株の合計が有効日の発行済み
 * の総数と一致することを確かめる。
 */
export const shareholderMovementInputSchema = z
  .strictObject({
    id,
    expected_revision: z.literal(0),
    /**
     * 異動の種類。譲渡（transfer）、発行（issuance）、消却（cancellation）、分割（split）、併合（consolidation）、
     * その他（other）。
     */
    kind: z.enum(["transfer", "issuance", "cancellation", "split", "consolidation", "other"]),
    effective_on: date,
    lines: z.array(lineSchema).min(1).max(1000),
    evidence: distinct(evidenceSchema, 1, 20),
    decision: decisionSchema.nullable(),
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
