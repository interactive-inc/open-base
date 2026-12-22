import { z } from "zod"

export type CommitteeMeeting = z.infer<typeof CommitteeChangeValue.committeeMeetingSchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "safety" | "health" | "safety_and_health"
  name: string
  workplace: string
  members: {
    employee_id: string
    seat:
      | "other"
      | "chair"
      | "safety_manager"
      | "health_supervisor"
      | "occupational_physician"
      | "safety_experienced"
      | "health_experienced"
      | "measurement_expert"
    recommended: boolean
  }[]
  status: "active" | "dissolved"
  reason: string | null
}>

export class CommitteeChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
  readonly name
  readonly workplace
  readonly members
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = CommitteeChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.name = value.name
    this.workplace = value.workplace
    this.members = value.members
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso.date()

  private static readonly sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  /** 委員会の種類。安全委員会（17条）、衛生委員会（18条）、安全衛生委員会（19条）。 */
  static readonly COMMITTEE_KINDS = ["safety", "health", "safety_and_health"] as const

  /**
   * 委員の区分。事業の実施を統括管理する者などの議長（各条2項1号）、安全管理者、衛生管理者、産業医、安全に関し経験を有する
   * 労働者、衛生に関し経験を有する労働者、作業環境測定士（18条3項、19条3項）、その他。事業者が指名した区分を残す。
   */
  static readonly COMMITTEE_SEATS = [
    "chair",
    "safety_manager",
    "health_supervisor",
    "occupational_physician",
    "safety_experienced",
    "health_experienced",
    "measurement_expert",
    "other",
  ] as const

  /**
   * 委員。Companyの従業員の識別子で指す。`recommended` は労働組合か労働者の過半数を代表する者の推薦に基づいて指名した
   * か（17条4項）。推薦の割合が足りるかは判定しない。
   */
  static readonly committeeMemberSchema = z.strictObject({
    employee_id: CommitteeChangeValue.id,
    seat: z.enum(CommitteeChangeValue.COMMITTEE_SEATS),
    recommended: z.boolean(),
  })

  /**
   * 委員会の版。種類は最初の版から変えない。委員の入れ替えは版で残し、議長は一人（各条2項ただし書）。取り消しは解散
   * （`dissolved`）の版で残し、それより後の版を足さない。構成が法令に足りるかは判定しない。
   */
  static readonly schema = z
    .strictObject({
      id: CommitteeChangeValue.id,
      expected_revision: CommitteeChangeValue.revision,
      kind: z.enum(CommitteeChangeValue.COMMITTEE_KINDS),
      name: CommitteeChangeValue.text(200),
      workplace: CommitteeChangeValue.text(200),
      members: z.array(CommitteeChangeValue.committeeMemberSchema).min(1).max(100),
      status: z.enum(["active", "dissolved"]),
      reason: CommitteeChangeValue.text(1000).nullable(),
    })
    .refine(
      (value) =>
        new Set(value.members.map((member) => member.employee_id)).size === value.members.length,
      { message: "duplicate member", path: ["members"] },
    )

  /** 議事の概要を労働者に周知した方法（安衛則23条3項）。掲示か備え付け、書面の交付、電磁的記録と常時確認できる機器。 */
  static readonly COMMITTEE_NOTICE_METHODS = ["posting", "document", "electronic"] as const

  /**
   * 委員会の開催と記録の版（安衛則23条4項）。委員会の意見とそれを踏まえて講じた措置の内容、その他の重要な議事、議事録の
   * 原本、議事の概要の周知を持つ。個人の健康の情報は書かない。委員会は最初の版から変えない。
   */
  static readonly committeeMeetingSchema = z.strictObject({
    id: CommitteeChangeValue.id,
    expected_revision: CommitteeChangeValue.revision,
    committee_id: CommitteeChangeValue.id,
    held_on: CommitteeChangeValue.date,
    recorded_on: CommitteeChangeValue.date,
    attendee_employee_ids: z
      .array(CommitteeChangeValue.id)
      .min(1)
      .max(100)
      .refine((values) => new Set(values).size === values.length, "duplicate"),
    opinions_and_measures: CommitteeChangeValue.text(10000),
    important_matters: CommitteeChangeValue.text(10000).nullable(),
    minutes: z
      .strictObject({ attachment_id: CommitteeChangeValue.id, sha256: CommitteeChangeValue.sha256 })
      .nullable(),
    notice: z
      .strictObject({
        informed_on: CommitteeChangeValue.date,
        method: z.enum(CommitteeChangeValue.COMMITTEE_NOTICE_METHODS),
      })
      .nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: CommitteeChangeValue.text(1000).nullable(),
  })
}
