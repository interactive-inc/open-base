import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import type { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string; committee: CommitteeEntity | null }>

/**
 * 議事の記録を保存する期間の規則の版。`starts_on` は施行日で、記録していなければ null（要確認）。公開した版の値は変えず、
 * 改正は新しい版を足して前の版の `ends_on` を決める。
 */
type CommitteeRetentionRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  years: number
}>

/** 労働安全衛生規則23条4項。委員会の開催の都度、意見と講じた措置の内容、重要な議事を記録し3年間保存する。 */
const RETENTION_RULE_VERSIONS: readonly CommitteeRetentionRuleVersion[] = [
  {
    id: "2026-12-20",
    starts_on: null,
    ends_on: null,
    sources: ["https://laws.e-gov.go.jp/law/347M50002000032 第23条第4項"],
    reviewed: "2026-12-20",
    years: 3,
  },
]

type CommitteeMeetingNotice = {
  informed_on: string
  method: "posting" | "document" | "electronic"
} | null

type Props = Readonly<{
  id: string
  baseRevision: number
  committeeId: string
  heldOn: string
  recordedOn: string
  attendeeEmployeeIds: string[]
  opinionsAndMeasures: string
  importantMatters: string | null
  minutes: { attachment_id: string; sha256: string } | null
  notice: CommitteeMeetingNotice
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 委員会の開催と記録の版。最初の版は解散していない委員会にだけ記録し、出席した人は読んだ委員会の版の委員に限る。訂正では、前の版の出席者は委員が入れ替わった後も残せる。開催の
 * 日と周知の日は会社の今日より後にせず、周知は開催の後。版を記録した日は今日。取り消した記録には版を足さない。
 */
export class CommitteeMeetingEntity {
  readonly id
  readonly baseRevision
  readonly committeeId
  readonly heldOn
  readonly recordedOn
  readonly attendeeEmployeeIds
  readonly opinionsAndMeasures
  readonly importantMatters
  readonly minutes
  readonly notice
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.committeeId = props.committeeId
    this.heldOn = props.heldOn
    this.recordedOn = props.recordedOn
    this.attendeeEmployeeIds = props.attendeeEmployeeIds
    this.opinionsAndMeasures = props.opinionsAndMeasures
    this.importantMatters = props.importantMatters
    this.minutes = props.minutes
    this.notice = props.notice
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: CommitteeMeetingChangeValue): CommitteeMeetingEntity {
    return new CommitteeMeetingEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      committeeId: command.committee_id,
      heldOn: command.held_on,
      recordedOn: command.recorded_on,
      attendeeEmployeeIds: command.attendee_employee_ids,
      opinionsAndMeasures: command.opinions_and_measures,
      importantMatters: command.important_matters,
      minutes: command.minutes,
      notice: command.notice,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: CommitteeMeetingChangeValue,
    context: RecordContext,
  ): CommitteeMeetingEntity | ApplicationError {
    return CommitteeMeetingEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: CommitteeMeetingChangeValue,
    context: RecordContext,
  ): CommitteeMeetingEntity | ApplicationError {
    return CommitteeMeetingEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /**
   * 議事の記録を保存する最後の日。この版を記録した日に年数を足した同じ月日にし、「三年間保存」より一日長く残す側に
   * 倒す。当てる規則が無ければ null。
   */
  get retainUntil() {
    const rule = RETENTION_RULE_VERSIONS.find(
      (version) =>
        (version.starts_on === null || version.starts_on <= this.recordedOn) &&
        (version.ends_on === null || this.recordedOn <= version.ends_on),
    )

    if (!rule) {
      return null
    }

    const value = new Date(`${this.recordedOn}T00:00:00Z`)

    value.setUTCFullYear(value.getUTCFullYear() + rule.years)

    return value.toISOString().slice(0, 10)
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: CommitteeMeetingChangeValue) {
    return sameJson(this, CommitteeMeetingEntity.from(command))
  }

  private static advance(
    previous: CommitteeMeetingEntity | null,
    command: CommitteeMeetingChangeValue,
    context: RecordContext,
  ): CommitteeMeetingEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("committee_meeting_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("committee_meeting_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("committee_meeting_voided")
    }

    if (previous && previous.committeeId !== command.committee_id) {
      return new ConflictError("committee_meeting_committee_fixed")
    }

    if (!context.committee || context.committee.id !== command.committee_id) {
      return new NotFoundError("committee_not_found")
    }

    if (!previous && context.committee.status !== "active") {
      return new NotFoundError("committee_not_found")
    }

    const members = new Set(context.committee.members.map((member) => member.employee_id))
    const kept = new Set(previous?.attendeeEmployeeIds ?? [])

    if (
      command.attendee_employee_ids.some(
        (employee) => !members.has(employee) && !kept.has(employee),
      )
    ) {
      return new ConflictError("committee_attendee_not_member")
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("committee_meeting_date_invalid")
    }

    if (
      command.held_on > context.today ||
      (command.notice && command.notice.informed_on > context.today)
    ) {
      return new ConflictError("committee_meeting_in_future")
    }

    if (command.notice && command.notice.informed_on < command.held_on) {
      return new ConflictError("committee_meeting_date_invalid")
    }

    return CommitteeMeetingEntity.from(command)
  }
}
