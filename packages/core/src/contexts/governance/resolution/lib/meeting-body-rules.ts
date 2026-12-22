export type MeetingBody = (typeof MEETING_BODIES)[number]

export type OfficerKind = (typeof OFFICER_KINDS)[number]

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
const MEETING_BODIES = ["shareholders", "board", "audit_board"] as const

/** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
const WRITTEN_RESOLUTION_BODIES = ["shareholders", "board"] as const

/**
 * 議事録の確定の前に、出席した役員等の全員の署名を求める会議体。取締役会は出席した取締役と監査役（会社法369条3項）、
 * 監査役会は出席した監査役（393条2項）。株主総会の議事録には署名を求めない。
 */
const SIGNED_MINUTES_BODIES = ["board", "audit_board"] as const satisfies readonly MeetingBody[]

/** 議事録の確定の前に署名を求める会議体か。 */
function minutesRequireSignatures(body: MeetingBody) {
  return (SIGNED_MINUTES_BODIES as readonly string[]).includes(body)
}

/**
 * 監査役会に出席者として加えられる区分。監査役会は監査役の全員で組織する（会社法390条1項）ので、任期を指すのは監査役
 * だけにする。報告のために出席した取締役、会計参与、会計監査人は、台帳の外の出席者として名前と立場を残す（施行規則109条
 * 3項4号）。
 */
const AUDIT_BOARD_ATTENDEE_KINDS = ["auditor", "other"] as const

/** 会議の状態。予定、開催した、取りやめた。取りやめた会議には版を足さない。 */
const MEETING_STATUSES = ["scheduled", "held", "cancelled"] as const

/**
 * 出席の方法。その場所、オンライン、電話、代理人、その他。代理人は株主だけが使う。施行規則72条3項1号と101条3項1号
 * の、その場所にいない出席者の出席の方法として議事録に残す。
 */
const ATTENDANCE_METHODS = ["in_person", "online", "phone", "proxy", "other"] as const

/**
 * 役員等として出席する人の区分。取締役、監査役、会計参与。どれもCompanyの役員等の任期を指す。代表取締役の任期は出席の
 * 根拠にせず、代表取締役も取締役の任期で出席する。会計参与は会社法376条1項の取締役会（計算書類等の承認）と、株主総会に
 * 出席する。
 */
const OFFICER_KINDS = ["director", "auditor", "accounting_advisor"] as const

/**
 * 議事録に署名する区分。取締役会では出席した取締役と監査役（会社法369条3項）、監査役会では出席した監査役（393条2項）。
 * 監査役会の出席者に取締役の任期はいないので、同じ区分で監査役だけになる。会計参与は署名しない。
 */
const SIGNER_KINDS = ["director", "auditor"] as const satisfies readonly OfficerKind[]

/** 出席者か対象者が役員等の任期を指すか。 */
function isOfficerKind(kind: string): kind is OfficerKind {
  return (OFFICER_KINDS as readonly string[]).includes(kind)
}
export const meetingBodyRules = Object.freeze({
  MEETING_BODIES,
  WRITTEN_RESOLUTION_BODIES,
  SIGNED_MINUTES_BODIES,
  minutesRequireSignatures,
  AUDIT_BOARD_ATTENDEE_KINDS,
  MEETING_STATUSES,
  ATTENDANCE_METHODS,
  OFFICER_KINDS,
  SIGNER_KINDS,
  isOfficerKind,
})
