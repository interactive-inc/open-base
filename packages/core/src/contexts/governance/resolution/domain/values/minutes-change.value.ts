import { z } from "zod"

type Props = Readonly<{
  meeting_id: string
  expected_revision: number
  status: "draft" | "confirmed"
  form: "paper" | "electronic"
  proceedings: string
  statements: string | null
  author_attendee_id: string | null
  notes: string | null
  original: { attachment_id: string; sha256: string } | null
  correction_reason: string | null
}>

/**
 * 議事録の版。記録の識別子は会議の識別子。下書きを重ねて、最後の下書きと同じ内容の確定の版を足す。確定した版は変えず、
 * 訂正は理由を付けた下書きから始める。取締役会の議事録は、出席した取締役と監査役の全員について、確定する下書きの版に
 * 検証の済んだ署名の記録がそろうまで確定できない。記載事項が法令に足りるかは判定しない。
 */
export class MinutesChangeValue {
  /** Systemの添付の識別子と、内容のハッシュ。保存のときに、記録する人が預けた添付として確かめて紐付ける。 */
  private static readonly attachmentSchema = z.strictObject({
    attachment_id: z.uuid().lowercase(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  })

  private static readonly schema = z.strictObject({
    /** 記録の識別子は会議の識別子。 */
    meeting_id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 議事録の状態。下書きと確定。確定した版は変えず、訂正は理由を付けた新しい版にする。 */
    status: z.enum(["draft", "confirmed"]),
    /** 議事録を作る形。書面と電磁的記録。 */
    form: z.enum(["paper", "electronic"]),
    /** 議事の経過の要領とその結果。 */
    proceedings: z.string().trim().min(1).max(20000),
    /** 法令の規定により述べられた意見か発言の概要。 */
    statements: z.string().trim().min(1).max(20000).nullable(),
    /**
     * 議事録の作成に係る職務を行った取締役の出席者の識別子（株主総会は施行規則72条3項6号）。監査役会の議事録の記載事項
     * （109条3項）には無いので、監査役会では持たない。
     */
    author_attendee_id: z.uuid().lowercase().nullable(),
    /** 招集の経緯など、その他に議事録に残す事項。 */
    notes: z.string().trim().min(1).max(5000).nullable(),
    /** 議事録の原本。Systemの添付の識別子とハッシュ。 */
    original: MinutesChangeValue.attachmentSchema.nullable(),
    /** 確定した版を訂正する理由。訂正の版とその下書きだけが持つ。 */
    correction_reason: z.string().trim().min(1).max(1000).nullable(),
  })

  readonly meeting_id
  readonly expected_revision
  readonly status
  readonly form
  readonly proceedings
  readonly statements
  readonly author_attendee_id
  readonly notes
  readonly original
  readonly correction_reason

  constructor(props: Props) {
    const value = MinutesChangeValue.schema.parse(props)

    this.meeting_id = value.meeting_id
    this.expected_revision = value.expected_revision
    this.status = value.status
    this.form = value.form
    this.proceedings = value.proceedings
    this.statements = value.statements
    this.author_attendee_id = value.author_attendee_id
    this.notes = value.notes
    this.original = value.original
    this.correction_reason = value.correction_reason
    Object.freeze(this)
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 下書きと同じ内容か。確定の版は最後の下書きの内容を変えない。 */
  hasSameContent(other: MinutesChangeValue) {
    return JSON.stringify(this.content) === JSON.stringify(other.content)
  }

  private get content() {
    return [
      this.form,
      this.proceedings,
      this.statements,
      this.author_attendee_id,
      this.notes,
      this.original,
      this.correction_reason,
    ]
  }
}
