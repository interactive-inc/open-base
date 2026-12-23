import { z } from "zod"
import { ResolutionReferencesValue } from "@open-base/core/governance/resolution/domain/values/resolution-references.value"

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

/** 一つの版の中で成り立つ規則を確かめるときに見る内容。 */
type Content = Readonly<{
  body: string
  place: string | null
  online_method: string | null
  closed_at: string | null
  chair_attendee_id: string | null
  attendees: ReadonlyArray<
    | Readonly<{
        id: string
        kind: "director" | "auditor" | "accounting_advisor"
        officer_id: string
      }>
    | Readonly<{ id: string; kind: "shareholder"; shareholder_id: string }>
    | Readonly<{ id: string; kind: "other" }>
  >
  agenda: ReadonlyArray<Readonly<{ id: string; number: number }>>
  status: string
}>

/**
 * 株主総会、取締役会か監査役会の版。会議体、日時、場所か方法、議長、出席者、議題を持つ。会議体は最初の版から変えない。
 * 出席する取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載を指し、会議の日の版を保存するときに
 * 固定する。監査役会では任期を指す出席者を監査役に限る。
 * 議長は出席者の一人で、代表取締役かどうかは問わない。会議を開く手続きが適法か、定足数を満たすか、会計参与の出席が
 * 必要な会議かは判定しない。
 */
export class MeetingChangeValue {
  /** 一つの会議で任期を指せる役員等の上限。Companyの役員等の任期は一度に100件まで読む。 */
  private static readonly MAX_OFFICERS = 100

  private static readonly dateSchema = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly timeSchema = z
    .string()
    .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u, "time")

  /** Companyの役員等の任期の識別子。 */
  private static readonly officerIdSchema = z.string().regex(/^\S{1,255}$/u)

  /** 前後の空白を含めて受け取ったまま残す名前。空白だけの値は受け付けない。 */
  private static readonly nameSchema = z
    .string()
    .min(1)
    .max(300)
    .refine((value) => value.trim().length > 0, "blank")

  /**
   * 出席の方法。その場所、オンライン、電話、代理人、その他。代理人は株主だけが使う。施行規則72条3項1号と101条3項1号
   * の、その場所にいない出席者の出席の方法として議事録に残す。
   */
  private static readonly methodSchema = z.enum(["in_person", "online", "phone", "proxy", "other"])

  /**
   * 会議の出席者。取締役、監査役、会計参与はCompanyの役員等の任期を指し、株主は株主名簿の記載を指す。どちらも保存するときに
   * 会議の日の版を固定する。従業員でない社外取締役と社外監査役も任期で出席する。台帳にいない出席者（会計監査人、招いた人
   * など）は名前と立場を受け取ったまま残す。識別子は議長、議事録を作った人、署名、特別の利害関係を指すために使い、版を
   * またいで同じ人に同じ識別子を使う。
   */
  private static readonly attendeeSchema = z
    .discriminatedUnion("kind", [
      z.strictObject({
        id: z.uuid().lowercase(),
        kind: z.literal("director"),
        officer_id: MeetingChangeValue.officerIdSchema,
        method: MeetingChangeValue.methodSchema,
      }),
      z.strictObject({
        id: z.uuid().lowercase(),
        kind: z.literal("auditor"),
        officer_id: MeetingChangeValue.officerIdSchema,
        method: MeetingChangeValue.methodSchema,
      }),
      z.strictObject({
        id: z.uuid().lowercase(),
        kind: z.literal("accounting_advisor"),
        officer_id: MeetingChangeValue.officerIdSchema,
        /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
        member_name: MeetingChangeValue.nameSchema.nullable(),
        method: MeetingChangeValue.methodSchema,
      }),
      z.strictObject({
        id: z.uuid().lowercase(),
        kind: z.literal("shareholder"),
        shareholder_id: z.uuid().lowercase(),
        method: MeetingChangeValue.methodSchema,
        /** 代理人の名前。代理人による出席のときだけ持つ。 */
        proxy_name: MeetingChangeValue.nameSchema.nullable(),
      }),
      z.strictObject({
        id: z.uuid().lowercase(),
        kind: z.literal("other"),
        name: MeetingChangeValue.nameSchema,
        /** 会計監査人、招いた人などの立場。 */
        capacity: z.string().trim().min(1).max(200),
        method: MeetingChangeValue.methodSchema,
      }),
    ])
    .refine(
      (attendee) =>
        attendee.kind === "shareholder"
          ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
          : attendee.method !== "proxy",
      "only a shareholder attends by proxy and a proxy has a name",
    )

  private static readonly agendaItemSchema = z.strictObject({
    id: z.uuid().lowercase(),
    number: z.number().int().min(1).max(999),
    title: z.string().trim().min(1).max(300),
    /** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
    kind: z.enum(["resolution", "report"]),
    /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
    proposer: z.string().trim().min(1).max(200).nullable(),
  })

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      body: z.enum(["shareholders", "board", "audit_board"]),
      title: z.string().trim().min(1).max(200),
      held_on: MeetingChangeValue.dateSchema,
      /** 開会の時刻。会社の時刻で受け取る。 */
      opened_at: MeetingChangeValue.timeSchema,
      /** 閉会の時刻。開催する前は持たない。 */
      closed_at: MeetingChangeValue.timeSchema.nullable(),
      /** 開催した場所。オンラインだけで開くときは持たない。 */
      place: z.string().trim().min(1).max(300).nullable(),
      /** オンラインや電話で参加させる方法の説明。 */
      online_method: z.string().trim().min(1).max(300).nullable(),
      chair_attendee_id: z.uuid().lowercase().nullable(),
      /** 出席者は200人まで。 */
      attendees: z.array(MeetingChangeValue.attendeeSchema).max(200),
      agenda: z.array(MeetingChangeValue.agendaItemSchema).min(1).max(100),
      status: z.enum(["scheduled", "held", "cancelled"]),
      reason: z.string().trim().min(1).max(1000),
    })
    .superRefine((value, context) => {
      for (const message of MeetingChangeValue.problemsOf(value)) {
        context.addIssue({ code: "custom", message })
      }
    })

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

  /** 一つの版の中で成り立つ規則に反する点。版をまたぐ規則は `MeetingEntity` が持つ。入口も同じ規則で断る。 */
  static problemsOf(this: void, props: Content) {
    const hasDuplicate = (values: readonly (string | number)[]) =>
      new Set(values).size !== values.length

    const references = props.attendees.flatMap((attendee) =>
      "officer_id" in attendee
        ? [`officer:${attendee.officer_id}`]
        : attendee.kind === "shareholder"
          ? [`shareholder:${attendee.shareholder_id}`]
          : [],
    )

    const problems: string[] = []

    if (props.place === null && props.online_method === null) {
      problems.push("a meeting has a place or an online method")
    }

    if (hasDuplicate(props.attendees.map((attendee) => attendee.id))) {
      problems.push("duplicate attendee")
    }

    if (hasDuplicate(references)) {
      problems.push("duplicate attendee reference")
    }

    if (
      props.attendees.filter((attendee) => "officer_id" in attendee).length >
      MeetingChangeValue.MAX_OFFICERS
    ) {
      problems.push("too many officers")
    }

    if (hasDuplicate(props.agenda.map((item) => item.id))) {
      problems.push("duplicate agenda item")
    }

    if (hasDuplicate(props.agenda.map((item) => item.number))) {
      problems.push("duplicate agenda number")
    }

    if (
      props.chair_attendee_id !== null &&
      !props.attendees.some((attendee) => attendee.id === props.chair_attendee_id)
    ) {
      problems.push("the chair is an attendee")
    }

    if (props.status === "held" && props.closed_at === null) {
      problems.push("a held meeting has a closing time")
    }

    // 監査役会は監査役の全員で組織する（会社法390条1項）ので、任期を指すのは監査役だけにする。報告のために出席した
    // 取締役、会計参与、会計監査人は、台帳の外の出席者として名前と立場を残す（施行規則109条3項4号）。
    if (
      props.body === "audit_board" &&
      props.attendees.some((attendee) => attendee.kind !== "auditor" && attendee.kind !== "other")
    ) {
      problems.push("an audit board takes auditors and attendees outside the registry")
    }

    return problems
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 会議の日の版を固定する相手。 */
  get references() {
    return new ResolutionReferencesValue({
      officers: this.attendees.flatMap((attendee) =>
        "officer_id" in attendee
          ? [{ attendee_id: attendee.id, officer_id: attendee.officer_id, kind: attendee.kind }]
          : [],
      ),
      shareholders: this.attendees.flatMap((attendee) =>
        attendee.kind === "shareholder"
          ? [{ attendee_id: attendee.id, shareholder_id: attendee.shareholder_id }]
          : [],
      ),
    })
  }

  /**
   * 議事録の確定の前に署名を求める出席者。取締役会では出席した取締役と監査役（会社法369条3項）、監査役会では出席した
   * 監査役（393条2項）。株主総会の議事録には署名を求めない。会計参与は出席しても署名しない。
   */
  get requiredSignerIds() {
    return this.body === "shareholders" ? [] : this.signerIds
  }

  /** 議事録に署名を記録できる出席者。監査役会の出席者に取締役の任期はいないので、監査役だけになる。 */
  get signerIds() {
    return this.attendees
      .filter((attendee) => attendee.kind === "director" || attendee.kind === "auditor")
      .map((attendee) => attendee.id)
  }

  /** 取締役の任期で出席した人か。 */
  hasDirector(attendeeId: string) {
    return this.attendees.some(
      (attendee) => attendee.id === attendeeId && attendee.kind === "director",
    )
  }
}
