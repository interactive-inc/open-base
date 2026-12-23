import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"

export type MeetingAttendee =
  | {
      id: string
      kind: "director"
      officer_id: string
      method: "in_person" | "other" | "phone" | "online" | "proxy"
    }
  | {
      id: string
      kind: "auditor"
      officer_id: string
      method: "in_person" | "other" | "phone" | "online" | "proxy"
    }
  | {
      id: string
      kind: "accounting_advisor"
      officer_id: string
      member_name: string | null
      method: "in_person" | "other" | "phone" | "online" | "proxy"
    }
  | {
      id: string
      kind: "shareholder"
      shareholder_id: string
      method: "in_person" | "other" | "phone" | "online" | "proxy"
      proxy_name: string | null
    }
  | {
      id: string
      kind: "other"
      name: string
      capacity: string
      method: "in_person" | "other" | "phone" | "online" | "proxy"
    }

export type AgendaItem = {
  id: string
  number: number
  title: string
  kind: "resolution" | "report"
  proposer: string | null
}

type Props = Readonly<{
  id: string
  expected_revision: number
  body: "shareholders" | "board" | "audit_board"
  title: string
  held_on: string
  opened_at: string
  closed_at: string | null
  place: string | null
  online_method: string | null
  chair_attendee_id: string | null
  attendees: MeetingAttendee[]
  agenda: AgendaItem[]
  status: "cancelled" | "scheduled" | "held"
  reason: string
}>

/**
 * 出席の方法。その場所、オンライン、電話、代理人、その他。代理人は株主だけが使う。施行規則72条3項1号と101条3項1号
 * の、その場所にいない出席者の出席の方法として議事録に残す。
 */
const methodSchema = z.enum(["in_person", "online", "phone", "proxy", "other"])

/**
 * 会議の出席者。取締役、監査役、会計参与はCompanyの役員等の任期を指し、株主は株主名簿の記載を指す。どちらも保存するときに
 * 会議の日の版を固定する。従業員でない社外取締役と社外監査役も任期で出席する。台帳にいない出席者（会計監査人、招いた人
 * など）は名前と立場を受け取ったまま残す。識別子は議長、議事録を作った人、署名、特別の利害関係を指すために使い、版を
 * またいで同じ人に同じ識別子を使う。
 */
const attendeeSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("director"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("auditor"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("accounting_advisor"),
      officer_id: resolutionFieldsRules.companyId,
      /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
      member_name: resolutionFieldsRules.asGiven(300).nullable(),
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("shareholder"),
      shareholder_id: resolutionFieldsRules.id,
      method: methodSchema,
      /** 代理人の名前。代理人による出席のときだけ持つ。 */
      proxy_name: resolutionFieldsRules.asGiven(300).nullable(),
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("other"),
      name: resolutionFieldsRules.asGiven(300),
      /** 会計監査人、招いた人などの立場。 */
      capacity: resolutionFieldsRules.text(200),
      method: methodSchema,
    }),
  ])
  .refine(
    (attendee) =>
      attendee.kind === "shareholder"
        ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
        : attendee.method !== "proxy",
    "only a shareholder attends by proxy and a proxy has a name",
  )

const agendaItemSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  number: z.number().int().min(1).max(999),
  title: resolutionFieldsRules.text(300),
  /** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
  kind: z.enum(["resolution", "report"]),
  /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
  proposer: resolutionFieldsRules.text(200).nullable(),
})

const schema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(["shareholders", "board", "audit_board"]),
    title: resolutionFieldsRules.text(200),
    held_on: resolutionFieldsRules.date,
    /** 開会の時刻。会社の時刻で受け取る。 */
    opened_at: resolutionFieldsRules.time,
    /** 閉会の時刻。開催する前は持たない。 */
    closed_at: resolutionFieldsRules.time.nullable(),
    /** 開催した場所。オンラインだけで開くときは持たない。 */
    place: resolutionFieldsRules.text(300).nullable(),
    /** オンラインや電話で参加させる方法の説明。 */
    online_method: resolutionFieldsRules.text(300).nullable(),
    chair_attendee_id: resolutionFieldsRules.id.nullable(),
    /** 出席者は200人まで。 */
    attendees: z.array(attendeeSchema).max(200),
    agenda: z.array(agendaItemSchema).min(1).max(100),
    status: z.enum(["scheduled", "held", "cancelled"]),
    reason: resolutionFieldsRules.text(1000),
  })
  .superRefine(meetingContentRules.check)

/**
 * 株主総会、取締役会か監査役会の版。会議体、日時、場所か方法、議長、出席者、議題を持つ。会議体は最初の版から変えない。
 * 出席する取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載を指し、会議の日の版を保存するときに
 * 固定する。監査役会では任期を指す出席者を監査役に限る。
 * 議長は出席者の一人で、代表取締役かどうかは問わない。会議を開く手続きが適法か、定足数を満たすか、会計参与の出席が
 * 必要な会議かは判定しない。
 */
export class MeetingChangeValue {
  readonly id
  readonly expected_revision
  readonly body
  readonly title
  readonly held_on
  readonly opened_at
  readonly closed_at
  readonly place
  readonly online_method
  readonly chair_attendee_id
  readonly attendees
  readonly agenda
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.body = value.body
    this.title = value.title
    this.held_on = value.held_on
    this.opened_at = value.opened_at
    this.closed_at = value.closed_at
    this.place = value.place
    this.online_method = value.online_method
    this.chair_attendee_id = value.chair_attendee_id
    this.attendees = value.attendees
    this.agenda = value.agenda
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
