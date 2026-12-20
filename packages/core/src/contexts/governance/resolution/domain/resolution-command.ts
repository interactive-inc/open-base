import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const time = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u, "time")
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u)

/** Companyの資源の識別子。役員等の任期（officer）、人物、従業員を指す。 */
const companyId = z.string().regex(/^\S{1,255}$/u)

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

/** 重ならない値を返す関数で、一覧の中の重なりを拒む。 */
const unique = <T>(values: readonly T[], key: (value: T) => string) =>
  new Set(values.map(key)).size === values.length

/** Systemの添付の識別子と、受け取った内容のハッシュ。添付の実在と内容は確かめずに受け取ったまま残す。 */
export const resolutionAttachmentSchema = z.strictObject({ attachment_id: id, sha256 })

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
export const MEETING_BODIES = ["shareholders", "board", "audit_board"] as const
export type MeetingBody = (typeof MEETING_BODIES)[number]

/** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
export const WRITTEN_RESOLUTION_BODIES = ["shareholders", "board"] as const

/**
 * 議事録の確定の前に、出席した役員等の全員の署名を求める会議体。取締役会は出席した取締役と監査役（会社法369条3項）、
 * 監査役会は出席した監査役（393条2項）。株主総会の議事録には署名を求めない。
 */
export const SIGNED_MINUTES_BODIES = [
  "board",
  "audit_board",
] as const satisfies readonly MeetingBody[]

/** 議事録の確定の前に署名を求める会議体か。 */
export function minutesRequireSignatures(body: MeetingBody) {
  return (SIGNED_MINUTES_BODIES as readonly string[]).includes(body)
}

/**
 * 監査役会に出席者として加えられる区分。監査役会は監査役の全員で組織する（会社法390条1項）ので、任期を指すのは監査役
 * だけにする。報告のために出席した取締役、会計参与、会計監査人は、台帳の外の出席者として名前と立場を残す（施行規則109条
 * 3項4号）。
 */
export const AUDIT_BOARD_ATTENDEE_KINDS = ["auditor", "other"] as const

/** 会議の状態。予定、開催した、取りやめた。取りやめた会議には版を足さない。 */
export const MEETING_STATUSES = ["scheduled", "held", "cancelled"] as const

/**
 * 出席の方法。その場所、オンライン、電話、代理人、その他。代理人は株主だけが使う。施行規則72条3項1号と101条3項1号
 * の、その場所にいない出席者の出席の方法として議事録に残す。
 */
export const ATTENDANCE_METHODS = ["in_person", "online", "phone", "proxy", "other"] as const

/**
 * 役員等として出席する人の区分。取締役、監査役、会計参与。どれもCompanyの役員等の任期を指す。代表取締役の任期は出席の
 * 根拠にせず、代表取締役も取締役の任期で出席する。会計参与は会社法376条1項の取締役会（計算書類等の承認）と、株主総会に
 * 出席する。
 */
export const OFFICER_KINDS = ["director", "auditor", "accounting_advisor"] as const
export type OfficerKind = (typeof OFFICER_KINDS)[number]

/**
 * 議事録に署名する区分。取締役会では出席した取締役と監査役（会社法369条3項）、監査役会では出席した監査役（393条2項）。
 * 監査役会の出席者に取締役の任期はいないので、同じ区分で監査役だけになる。会計参与は署名しない。
 */
export const SIGNER_KINDS = ["director", "auditor"] as const satisfies readonly OfficerKind[]

/** 出席者か対象者が役員等の任期を指すか。 */
export function isOfficerKind(kind: string): kind is OfficerKind {
  return (OFFICER_KINDS as readonly string[]).includes(kind)
}

const method = z.enum(ATTENDANCE_METHODS)

/**
 * 会議の出席者。取締役、監査役、会計参与はCompanyの役員等の任期を指し、株主は株主名簿の記載を指す。どちらも保存するときに
 * 会議の日の版を固定する。従業員でない社外取締役と社外監査役も任期で出席する。台帳にいない出席者（会計監査人、招いた人
 * など）は名前と立場を受け取ったまま残す。識別子は議長、議事録を作った人、署名、特別の利害関係を指すために使い、版を
 * またいで同じ人に同じ識別子を使う。
 */
export const meetingAttendeeSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ id, kind: z.literal("director"), officer_id: companyId, method }),
    z.strictObject({ id, kind: z.literal("auditor"), officer_id: companyId, method }),
    z.strictObject({
      id,
      kind: z.literal("accounting_advisor"),
      officer_id: companyId,
      /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
      member_name: asGiven(300).nullable(),
      method,
    }),
    z.strictObject({
      id,
      kind: z.literal("shareholder"),
      shareholder_id: id,
      method,
      /** 代理人の名前。代理人による出席のときだけ持つ。 */
      proxy_name: asGiven(300).nullable(),
    }),
    z.strictObject({
      id,
      kind: z.literal("other"),
      name: asGiven(300),
      /** 会計監査人、招いた人などの立場。 */
      capacity: text(200),
      method,
    }),
  ])
  .refine(
    (attendee) =>
      attendee.kind === "shareholder"
        ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
        : attendee.method !== "proxy",
    "only a shareholder attends by proxy and a proxy has a name",
  )
export type MeetingAttendee = z.infer<typeof meetingAttendeeSchema>

/** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
export const AGENDA_KINDS = ["resolution", "report"] as const

export const agendaItemSchema = z.strictObject({
  id,
  number: z.number().int().min(1).max(999),
  title: text(300),
  kind: z.enum(AGENDA_KINDS),
  /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
  proposer: text(200).nullable(),
})
export type AgendaItem = z.infer<typeof agendaItemSchema>

/** 一つの会議に書ける出席者の上限。Companyの役員等の任期は一度に100件まで読む。 */
export const MAX_MEETING_ATTENDEES = 200
export const MAX_MEETING_OFFICERS = 100

const meetingFields = {
  id,
  expected_revision: revision,
  body: z.enum(MEETING_BODIES),
  title: text(200),
  held_on: date,
  /** 開会の時刻。会社の時刻で受け取る。 */
  opened_at: time,
  /** 閉会の時刻。開催する前は持たない。 */
  closed_at: time.nullable(),
  /** 開催した場所。オンラインだけで開くときは持たない。 */
  place: text(300).nullable(),
  /** オンラインや電話で参加させる方法の説明。 */
  online_method: text(300).nullable(),
  chair_attendee_id: id.nullable(),
  attendees: z.array(meetingAttendeeSchema).max(MAX_MEETING_ATTENDEES),
  agenda: z.array(agendaItemSchema).min(1).max(100),
  status: z.enum(MEETING_STATUSES),
  reason: text(1000),
}

type MeetingFields = z.infer<z.ZodObject<typeof meetingFields>>

function checkMeeting(value: MeetingFields, context: z.RefinementCtx) {
  const issue = (message: string) => context.addIssue({ code: "custom", message })
  if (value.place === null && value.online_method === null)
    issue("a meeting has a place or an online method")
  if (!unique(value.attendees, (attendee) => attendee.id)) issue("duplicate attendee")
  const references = value.attendees.flatMap((attendee) =>
    "officer_id" in attendee
      ? [`officer:${attendee.officer_id}`]
      : attendee.kind === "shareholder"
        ? [`shareholder:${attendee.shareholder_id}`]
        : [],
  )
  if (!unique(references, (reference) => reference)) issue("duplicate attendee reference")
  if (
    value.attendees.filter((attendee) => isOfficerKind(attendee.kind)).length > MAX_MEETING_OFFICERS
  )
    issue("too many officers")
  if (!unique(value.agenda, (item) => item.id)) issue("duplicate agenda item")
  if (!unique(value.agenda, (item) => String(item.number))) issue("duplicate agenda number")
  if (
    value.chair_attendee_id !== null &&
    !value.attendees.some((attendee) => attendee.id === value.chair_attendee_id)
  )
    issue("the chair is an attendee")
  if (value.status === "held" && value.closed_at === null)
    issue("a held meeting has a closing time")
  if (
    value.body === "audit_board" &&
    value.attendees.some(
      (attendee) => !(AUDIT_BOARD_ATTENDEE_KINDS as readonly string[]).includes(attendee.kind),
    )
  )
    issue("an audit board takes auditors and attendees outside the registry")
}

/**
 * 株主総会、取締役会か監査役会の版。会議体、日時、場所か方法、議長、出席者、議題を持つ。会議体は最初の版から変えない。
 * 出席する取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載を指し、会議の日の版を保存するときに
 * 固定する。監査役会では任期を指す出席者を監査役に限る。
 * 議長は出席者の一人で、代表取締役かどうかは問わない。会議を開く手続きが適法か、定足数を満たすか、会計参与の出席が
 * 必要な会議かは判定しない。
 */
export const meetingCommandSchema = z.strictObject(meetingFields).superRefine(checkMeeting)
export type MeetingCommand = z.infer<typeof meetingCommandSchema>

/**
 * 出席者か対象者ごとに固定した、会議の日か提案した日のCompanyの役員等の任期の版。区分と社外の旨も固定する。就任した人が
 * 従業員を兼ねるときだけ従業員の識別子を持つ。取締役は、同じ人がその日に代表取締役の任期も持つときにその版を持つ。
 */
export const frozenOfficerSchema = z
  .strictObject({
    attendee_id: id,
    officer_id: companyId,
    officer_revision: z.number().int().min(1),
    kind: z.enum(OFFICER_KINDS),
    holder_type: z.enum(["person", "corporation"]),
    person_id: companyId.nullable(),
    employee_id: companyId.nullable(),
    outside: z.boolean(),
    /** 任期の始まりと、退任の日。退任の日もその任期に含む。 */
    starts_on: date,
    ended_on: date.nullable(),
    representative: z
      .strictObject({ officer_id: companyId, officer_revision: z.number().int().min(1) })
      .nullable(),
    /** 読んだCompanyの会社の版。 */
    organization_revision: z.number().int().min(0),
  })
  .refine(
    (officer) => (officer.holder_type === "person") === (officer.person_id !== null),
    "a person term has a person and a corporation term has none",
  )
  .refine(
    (officer) => officer.employee_id === null || officer.holder_type === "person",
    "only a person is an employee",
  )
  .refine(
    (officer) => !officer.outside || officer.kind !== "accounting_advisor",
    "only a director or an auditor is outside",
  )
  .refine(
    (officer) => officer.representative === null || officer.kind === "director",
    "only a director is a representative",
  )
export type FrozenOfficer = z.infer<typeof frozenOfficerSchema>

/**
 * 固定した任期のうち、同じ人を二度指すもの。再任の日には前の任期と後の任期が同じ日に並ぶので、任期が違っても同じ人物は
 * 一人として数える。法人の任期は任期の識別子で数える。`except` に渡した識別子は数えない。
 */
export function duplicateOfficerHolders(
  officers: ReadonlyArray<Pick<FrozenOfficer, "attendee_id" | "officer_id" | "person_id">>,
  except: ReadonlyArray<string> = [],
) {
  const seen = new Set<string>()
  const duplicates: string[] = []
  for (const officer of officers) {
    if (except.includes(officer.attendee_id)) continue
    const holder =
      officer.person_id === null ? `officer:${officer.officer_id}` : `person:${officer.person_id}`
    if (seen.has(holder)) duplicates.push(officer.attendee_id)
    seen.add(holder)
  }
  return duplicates
}

/** 出席者ごとに固定した、会議の日の株主名簿の記載の版。 */
export const frozenShareholderSchema = z.strictObject({
  attendee_id: id,
  shareholder_id: id,
  shareholder_revision: z.number().int().min(1),
})
export type FrozenShareholder = z.infer<typeof frozenShareholderSchema>

export const frozenReferencesSchema = z.strictObject({
  officers: z.array(frozenOfficerSchema).max(MAX_MEETING_OFFICERS),
  shareholders: z.array(frozenShareholderSchema).max(1000),
})
export type FrozenReferences = z.infer<typeof frozenReferencesSchema>

/** 保存した会議の版。受け取った内容に、固定した版を足したもの。 */
export const storedMeetingSchema = z
  .strictObject({ ...meetingFields, frozen: frozenReferencesSchema })
  .superRefine(checkMeeting)
export type StoredMeetingCommand = z.infer<typeof storedMeetingSchema>

/** 議題ごとの結果。可決、否決、取り下げ、報告。 */
export const RESOLUTION_RESULTS = ["adopted", "rejected", "withdrawn", "reported"] as const

const meetingResolutionFields = {
  /** 記録の識別子は議題の識別子。 */
  agenda_item_id: id,
  meeting_id: id,
  expected_revision: revision,
  result: z.enum(RESOLUTION_RESULTS),
  /** 賛成、反対、棄権の数。任意で、数え方は判定しない。 */
  votes: z
    .strictObject({
      for: z.number().int().min(0).max(1_000_000_000_000),
      against: z.number().int().min(0).max(1_000_000_000_000),
      abstained: z.number().int().min(0).max(1_000_000_000_000),
    })
    .nullable(),
  /** 決議について特別の利害関係を持つ取締役の出席者の識別子（施行規則101条3項5号）。 */
  special_interest_attendee_ids: distinct(id, 0, 50),
  /** 議事の経過の要領。 */
  summary: text(5000).nullable(),
  reason: text(1000),
}

/**
 * 議題ごとの決議の結果の版。記録の識別子は議題の識別子。可決、否決、取り下げ、報告を、任意の賛否の数とともに記録する。
 * 決議が有効か、定足数と賛成の数が足りるかは判定せず、決まったことだけを残す。
 */
export const meetingResolutionCommandSchema = z
  .strictObject(meetingResolutionFields)
  .refine(
    (value) => value.votes === null || value.result === "adopted" || value.result === "rejected",
    "votes only for an adopted or rejected item",
  )
export type MeetingResolutionCommand = z.infer<typeof meetingResolutionCommandSchema>

/** 保存した決議の版。決議を記録したときの会議の版を固定する。 */
export const storedMeetingResolutionSchema = z.strictObject({
  ...meetingResolutionFields,
  meeting_revision: z.number().int().min(1),
})
export type StoredMeetingResolutionCommand = z.infer<typeof storedMeetingResolutionSchema>

/** 議事録の状態。下書きと確定。確定した版は変えず、訂正は理由を付けた新しい版にする。 */
export const MINUTES_STATUSES = ["draft", "confirmed"] as const

/** 議事録を作る形。書面と電磁的記録。 */
export const MINUTES_FORMS = ["paper", "electronic"] as const
export type MinutesForm = (typeof MINUTES_FORMS)[number]

const minutesFields = {
  /** 記録の識別子は会議の識別子。 */
  meeting_id: id,
  expected_revision: revision,
  status: z.enum(MINUTES_STATUSES),
  form: z.enum(MINUTES_FORMS),
  /** 議事の経過の要領とその結果。 */
  proceedings: text(20000),
  /** 法令の規定により述べられた意見か発言の概要。 */
  statements: text(20000).nullable(),
  /**
   * 議事録の作成に係る職務を行った取締役の出席者の識別子（株主総会は施行規則72条3項6号）。監査役会の議事録の記載事項
   * （109条3項）には無いので、監査役会では持たない。
   */
  author_attendee_id: id.nullable(),
  /** 招集の経緯など、その他に議事録に残す事項。 */
  notes: text(5000).nullable(),
  /** 議事録の原本。Systemの添付の識別子とハッシュ。 */
  original: resolutionAttachmentSchema.nullable(),
  /** 確定した版を訂正する理由。訂正の版とその下書きだけが持つ。 */
  correction_reason: text(1000).nullable(),
}

/**
 * 議事録の版。記録の識別子は会議の識別子。下書きを重ねて、最後の下書きと同じ内容の確定の版を足す。確定した版は変えず、
 * 訂正は理由を付けた下書きから始める。取締役会の議事録は、出席した取締役と監査役の全員について、確定する下書きの版に
 * 検証の済んだ署名の記録がそろうまで確定できない。記載事項が法令に足りるかは判定しない。
 */
export const minutesCommandSchema = z.strictObject(minutesFields)
export type MinutesCommand = z.infer<typeof minutesCommandSchema>

/** 保存した議事録の版。会議の版、議題ごとの決議の版、訂正する確定の版を固定する。 */
export const storedMinutesSchema = z.strictObject({
  ...minutesFields,
  meeting_revision: z.number().int().min(1),
  resolution_revisions: z.array(
    z.strictObject({ agenda_item_id: id, revision: z.number().int().min(1) }),
  ),
  corrects_revision: z.number().int().min(1).nullable(),
})
export type StoredMinutesCommand = z.infer<typeof storedMinutesSchema>

/** 署名の方法。署名、記名押印、電子署名。電磁的記録の議事録は電子署名（施行規則225条）、書面は署名か記名押印。 */
export const SIGNATURE_METHODS = ["signature", "name_and_seal", "electronic_signature"] as const

/** 外から受け取った検証の結果。 */
export const SIGNATURE_OUTCOMES = ["verified", "failed"] as const

/**
 * 議事録の署名の記録。出席した取締役か監査役が、議事録の下書きの版に署名か記名押印か電子署名をしたことを、外で検証した
 * 結果とともに残す。この基盤は署名も検証もせず、添付の識別子、ハッシュ、検証の結果、検証した者と日時を受け取ったまま
 * 残す。追記だけで、同じ人の後の記録が前の記録に代わる。
 */
export const minutesSignatureCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  meeting_id: id,
  minutes_revision: z.number().int().min(1).max(2147483647),
  attendee_id: id,
  method: z.enum(SIGNATURE_METHODS),
  verification: z.strictObject({
    attachment_id: id,
    sha256,
    outcome: z.enum(SIGNATURE_OUTCOMES),
    /** 検証した者。電子署名の検証の仕組みの名前か、確かめた人。 */
    verifier: text(200),
    verified_at: instant,
  }),
  note: text(1000).nullable(),
})
export type MinutesSignatureCommand = z.infer<typeof minutesSignatureCommandSchema>

/** 定款の定めの記録の識別子。会社に一つだけ持つ。 */
export const RESOLUTION_ARTICLES_ID = "00000000-0000-4000-8000-000000000370"

/**
 * 決議の省略に関する定款の定めの版。取締役会の決議の省略（会社法370条）を定款で定めたかを、有効日と定款の条の参照とともに
 * 版で持つ。有効日は前の版より前にしない。定款の解釈はしない。
 */
export const resolutionArticlesCommandSchema = z.strictObject({
  expected_revision: revision,
  board_written_resolution: z.boolean(),
  effective_on: date,
  /** 定款の条の参照。第何条など。 */
  article_reference: text(300),
  document: resolutionAttachmentSchema.nullable(),
  reason: text(1000),
})
export type ResolutionArticlesCommand = z.infer<typeof resolutionArticlesCommandSchema>

/** 決議の省略の提案の状態。提案中と取り下げ。 */
export const WRITTEN_RESOLUTION_STATUSES = ["proposed", "withdrawn"] as const

/** 一つの提案に書ける対象者の上限。 */
export const MAX_WRITTEN_TARGETS = 1000

const writtenTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id, kind: z.literal("director"), officer_id: companyId }),
  z.strictObject({ id, kind: z.literal("shareholder"), shareholder_id: id }),
])
export type WrittenTarget = z.infer<typeof writtenTargetSchema>

const writtenFields = {
  id,
  expected_revision: revision,
  body: z.enum(WRITTEN_RESOLUTION_BODIES),
  proposed_on: date,
  /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
  proposer: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("director"), officer_id: companyId }),
    z.strictObject({ kind: z.literal("shareholder"), shareholder_id: id }),
  ]),
  subject: text(300),
  /** 提案の内容。 */
  content: text(20000),
  /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。 */
  targets: z.array(writtenTargetSchema).min(1).max(MAX_WRITTEN_TARGETS),
  /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
  auditors: z.array(z.strictObject({ id, officer_id: companyId })).max(MAX_MEETING_OFFICERS),
  status: z.enum(WRITTEN_RESOLUTION_STATUSES),
  reason: text(1000),
}

type WrittenFields = z.infer<z.ZodObject<typeof writtenFields>>

/** 固定した版の中で、提案した人を指す識別子。対象者と監査役には使わせない。 */
export const PROPOSER_REFERENCE_ID = "00000000-0000-4000-8000-000000000000"

function checkWritten(value: WrittenFields, context: z.RefinementCtx) {
  const issue = (message: string) => context.addIssue({ code: "custom", message })
  const ids = [...value.targets.map((target) => target.id), ...value.auditors.map((a) => a.id)]
  if (!unique(ids, (item) => item)) issue("duplicate target")
  if (ids.includes(PROPOSER_REFERENCE_ID)) issue("reserved target id")
  const references = [
    ...value.targets.map((target) =>
      target.kind === "director"
        ? `officer:${target.officer_id}`
        : `shareholder:${target.shareholder_id}`,
    ),
    ...value.auditors.map((auditor) => `officer:${auditor.officer_id}`),
  ]
  if (!unique(references, (item) => item)) issue("duplicate target reference")
  if (value.body === "board") {
    if (value.targets.some((target) => target.kind !== "director"))
      issue("a board proposal asks directors")
    if (value.proposer.kind !== "director") issue("a director proposes to the board")
    if (value.targets.length + value.auditors.length > MAX_MEETING_OFFICERS)
      issue("too many officers")
  } else {
    if (value.targets.some((target) => target.kind !== "shareholder"))
      issue("a shareholders proposal asks shareholders")
    if (value.auditors.length > 0) issue("auditors object only to a board proposal")
  }
}

/**
 * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
 * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
 * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
 */
export const writtenResolutionCommandSchema = z
  .strictObject(writtenFields)
  .superRefine(checkWritten)
export type WrittenResolutionCommand = z.infer<typeof writtenResolutionCommandSchema>

/** 保存した提案の版。対象者、監査役、提案した人の版と、取締役会では定款の定めの版を固定する。 */
export const storedWrittenResolutionSchema = z
  .strictObject({
    ...writtenFields,
    frozen: frozenReferencesSchema,
    articles_revision: z.number().int().min(1).nullable(),
  })
  .superRefine(checkWritten)
export type StoredWrittenResolutionCommand = z.infer<typeof storedWrittenResolutionSchema>

/** 意思表示の種類。対象者の同意と、監査役の異議。 */
export const WRITTEN_DECLARATION_KINDS = ["consent", "objection"] as const

/**
 * 決議の省略への意思表示の記録。対象者ごとの同意か、監査役の異議を、届いた日時、書面か電磁的記録か、その書面の添付とともに
 * 残す。追記だけで、一人に一つ。最後の同意が届いた日時を決議の日時とし、一人でも同意していなければ決議にしない。
 */
export const writtenConsentCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  written_resolution_id: id,
  /** 同意した提案の版。 */
  proposal_revision: z.number().int().min(1).max(2147483647),
  /** 対象者か監査役の識別子。 */
  target_id: id,
  kind: z.enum(WRITTEN_DECLARATION_KINDS),
  /** 意思表示が届いた日時。 */
  declared_at: instant,
  form: z.enum(MINUTES_FORMS),
  document: resolutionAttachmentSchema.nullable(),
  note: text(1000).nullable(),
})
export type WrittenConsentCommand = z.infer<typeof writtenConsentCommandSchema>

/** 閲覧と謄写の請求をした人の区分。株主、債権者、親会社社員、その他。 */
export const RESOLUTION_REQUESTER_TYPES = [
  "shareholder",
  "creditor",
  "parent_company_member",
  "other",
] as const

/** 請求の種類。閲覧（inspection）と謄写（copy）。 */
export const RESOLUTION_INSPECTION_KINDS = ["inspection", "copy"] as const

/** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
export const RESOLUTION_INSPECTION_STATUSES = ["received", "complied", "refused"] as const
export type ResolutionInspectionStatus = (typeof RESOLUTION_INSPECTION_STATUSES)[number]

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可
 * の参照は最初の版から変えない。応じたか拒んだかを対応した日とともに記録し、拒んだときは理由を残す。拒むかどうかは人が
 * 判断し、この基盤は判定しない。
 */
export const resolutionInspectionCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("minutes"), meeting_id: id }),
      z.strictObject({ type: z.literal("written_resolution"), written_resolution_id: id }),
    ]),
    requester: z.strictObject({
      type: z.enum(RESOLUTION_REQUESTER_TYPES),
      /** 請求者の氏名か名称。受け取ったまま残し、株主名簿の記載とは結び付けない。 */
      name: asGiven(300),
    }),
    kinds: distinct(z.enum(RESOLUTION_INSPECTION_KINDS), 1, 2),
    stated_reason: text(3000),
    received_on: date,
    /** 裁判所の許可を得た請求では、その許可の参照（会社法318条5項、371条3項から5項、394条2項と3項）。 */
    court_permission: text(500).nullable(),
    status: z.enum(RESOLUTION_INSPECTION_STATUSES),
    responded_on: date.nullable(),
    refusal_reason: text(1000).nullable(),
    note: text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has a reason and other states have none",
  )
export type ResolutionInspectionCommand = z.infer<typeof resolutionInspectionCommandSchema>
