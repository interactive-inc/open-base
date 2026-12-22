import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"

export type MeetingAttendee = z.infer<typeof MeetingChangeValue.meetingAttendeeSchema>

export type AgendaItem = z.infer<typeof MeetingChangeValue.agendaItemSchema>

type MeetingFields = z.infer<z.ZodObject<typeof MeetingChangeValue.meetingFields>>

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
  attendees: (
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
  )[]
  agenda: {
    id: string
    number: number
    title: string
    kind: "resolution" | "report"
    proposer: string | null
  }[]
  status: "cancelled" | "scheduled" | "held"
  reason: string
}>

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
    const value = MeetingChangeValue.schema.parse(props)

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

  private static readonly method = z.enum(meetingBodyRules.ATTENDANCE_METHODS)

  /**
   * 会議の出席者。取締役、監査役、会計参与はCompanyの役員等の任期を指し、株主は株主名簿の記載を指す。どちらも保存するときに
   * 会議の日の版を固定する。従業員でない社外取締役と社外監査役も任期で出席する。台帳にいない出席者（会計監査人、招いた人
   * など）は名前と立場を受け取ったまま残す。識別子は議長、議事録を作った人、署名、特別の利害関係を指すために使い、版を
   * またいで同じ人に同じ識別子を使う。
   */
  static readonly meetingAttendeeSchema = z
    .discriminatedUnion("kind", [
      z.strictObject({
        id: resolutionFieldsRules.id,
        kind: z.literal("director"),
        officer_id: resolutionFieldsRules.companyId,
        method: MeetingChangeValue.method,
      }),
      z.strictObject({
        id: resolutionFieldsRules.id,
        kind: z.literal("auditor"),
        officer_id: resolutionFieldsRules.companyId,
        method: MeetingChangeValue.method,
      }),
      z.strictObject({
        id: resolutionFieldsRules.id,
        kind: z.literal("accounting_advisor"),
        officer_id: resolutionFieldsRules.companyId,
        /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
        member_name: resolutionFieldsRules.asGiven(300).nullable(),
        method: MeetingChangeValue.method,
      }),
      z.strictObject({
        id: resolutionFieldsRules.id,
        kind: z.literal("shareholder"),
        shareholder_id: resolutionFieldsRules.id,
        method: MeetingChangeValue.method,
        /** 代理人の名前。代理人による出席のときだけ持つ。 */
        proxy_name: resolutionFieldsRules.asGiven(300).nullable(),
      }),
      z.strictObject({
        id: resolutionFieldsRules.id,
        kind: z.literal("other"),
        name: resolutionFieldsRules.asGiven(300),
        /** 会計監査人、招いた人などの立場。 */
        capacity: resolutionFieldsRules.text(200),
        method: MeetingChangeValue.method,
      }),
    ])
    .refine(
      (attendee) =>
        attendee.kind === "shareholder"
          ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
          : attendee.method !== "proxy",
      "only a shareholder attends by proxy and a proxy has a name",
    )

  /** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
  static readonly AGENDA_KINDS = ["resolution", "report"] as const

  static readonly agendaItemSchema = z.strictObject({
    id: resolutionFieldsRules.id,
    number: z.number().int().min(1).max(999),
    title: resolutionFieldsRules.text(300),
    kind: z.enum(MeetingChangeValue.AGENDA_KINDS),
    /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
    proposer: resolutionFieldsRules.text(200).nullable(),
  })

  /** 一つの会議に書ける出席者の上限。Companyの役員等の任期は一度に100件まで読む。 */
  static readonly MAX_MEETING_ATTENDEES = 200

  static readonly MAX_MEETING_OFFICERS = 100

  static readonly meetingFields = {
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(meetingBodyRules.MEETING_BODIES),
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
    attendees: z
      .array(MeetingChangeValue.meetingAttendeeSchema)
      .max(MeetingChangeValue.MAX_MEETING_ATTENDEES),
    agenda: z.array(MeetingChangeValue.agendaItemSchema).min(1).max(100),
    status: z.enum(meetingBodyRules.MEETING_STATUSES),
    reason: resolutionFieldsRules.text(1000),
  }

  static checkMeeting(this: void, value: MeetingFields, context: z.RefinementCtx) {
    const issue = (message: string) => context.addIssue({ code: "custom", message })

    if (value.place === null && value.online_method === null) {
      issue("a meeting has a place or an online method")
    }

    if (!resolutionFieldsRules.unique(value.attendees, (attendee) => attendee.id)) {
      issue("duplicate attendee")
    }

    const references = value.attendees.flatMap((attendee) =>
      "officer_id" in attendee
        ? [`officer:${attendee.officer_id}`]
        : attendee.kind === "shareholder"
          ? [`shareholder:${attendee.shareholder_id}`]
          : [],
    )

    if (!resolutionFieldsRules.unique(references, (reference) => reference)) {
      issue("duplicate attendee reference")
    }

    if (
      value.attendees.filter((attendee) => meetingBodyRules.isOfficerKind(attendee.kind)).length >
      MeetingChangeValue.MAX_MEETING_OFFICERS
    ) {
      issue("too many officers")
    }

    if (!resolutionFieldsRules.unique(value.agenda, (item) => item.id)) {
      issue("duplicate agenda item")
    }

    if (!resolutionFieldsRules.unique(value.agenda, (item) => String(item.number))) {
      issue("duplicate agenda number")
    }

    if (
      value.chair_attendee_id !== null &&
      !value.attendees.some((attendee) => attendee.id === value.chair_attendee_id)
    ) {
      issue("the chair is an attendee")
    }

    if (value.status === "held" && value.closed_at === null) {
      issue("a held meeting has a closing time")
    }

    if (
      value.body === "audit_board" &&
      value.attendees.some(
        (attendee) =>
          !(meetingBodyRules.AUDIT_BOARD_ATTENDEE_KINDS as readonly string[]).includes(
            attendee.kind,
          ),
      )
    ) {
      issue("an audit board takes auditors and attendees outside the registry")
    }
  }

  /**
   * 株主総会、取締役会か監査役会の版。会議体、日時、場所か方法、議長、出席者、議題を持つ。会議体は最初の版から変えない。
   * 出席する取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載を指し、会議の日の版を保存するときに
   * 固定する。監査役会では任期を指す出席者を監査役に限る。
   * 議長は出席者の一人で、代表取締役かどうかは問わない。会議を開く手続きが適法か、定足数を満たすか、会計参与の出席が
   * 必要な会議かは判定しない。
   */
  static readonly schema = z
    .strictObject(MeetingChangeValue.meetingFields)
    .superRefine(MeetingChangeValue.checkMeeting)
}
