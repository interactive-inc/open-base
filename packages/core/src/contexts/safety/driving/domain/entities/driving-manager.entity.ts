import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string }>

/**
 * 安全運転管理者と副安全運転管理者の選任が要る台数と、届出の期限の規則の版。基盤は台数を数えず、選任が要るかを判定せず、
 * 選任を求めない。導入先が自分の使用の本拠ごとに確かめるための値として持つ。`starts_on` は施行日で、記録していなければ
 * null（要確認）。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
type DrivingManagerRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  /** 乗車定員がこの人数以上の自動車は、この台数以上で安全運転管理者を選任する。 */
  large_passenger_capacity: number
  large_passenger_threshold: number
  /** その他の自動車は、この台数以上で安全運転管理者を選任する。 */
  other_threshold: number
  /** 大型自動二輪車と普通自動二輪車は一台をこの台数として数える。 */
  motorcycle_weight: number
  /** この台数以上で副安全運転管理者を選任し、この台数を超えるごとに一人を加える。 */
  deputy_threshold: number
  deputy_step: number
  /** 選任と解任の届出は、選任か解任の日からこの日数以内。 */
  notice_within_days: number
}>

/**
 * 道路交通法74条の3第1項、第4項、第5項と施行規則9条の8、9条の11。乗車定員11人以上の自動車は1台、その他は5台以上で
 * 安全運転管理者を、20台以上で副安全運転管理者を選任し、40台以上では20台を超えるごとに一人を加える。二輪の自動車は
 * 0.5台として数える。選任と解任は15日以内に公安委員会に届け出る。
 */
const MANAGER_RULE_VERSIONS: readonly DrivingManagerRuleVersion[] = [
  {
    id: "2026-12-20",
    starts_on: null,
    ends_on: null,
    sources: [
      "https://laws.e-gov.go.jp/law/335AC0000000105 第74条の3",
      "https://laws.e-gov.go.jp/law/335M50000002060 第9条の8、第9条の11",
    ],
    reviewed: "2026-12-20",
    large_passenger_capacity: 11,
    large_passenger_threshold: 1,
    other_threshold: 5,
    motorcycle_weight: 0.5,
    deputy_threshold: 20,
    deputy_step: 20,
    notice_within_days: 15,
  },
]

type Props = Readonly<{
  id: string
  baseRevision: number
  role: "manager" | "deputy"
  employeeId: string
  homeBase: string
  startsOn: string
  endsOn: string | null
  appointmentNotice: { notified_on: string; reference: string } | null
  dismissalNotice: { notified_on: string; reference: string } | null
  status: "designated" | "voided"
  reason: string | null
}>

/**
 * 安全運転管理者か副安全運転管理者の選任の版。最初の版は選任で理由を持たず、二つ目からの版は理由を持つ。役割、従業員、
 * 使用の本拠は変えず、取り消した選任には版を足さない。選任の日と届出の日は会社の今日より後にしない。解任の日は先の日でも
 * よい。要件を備えるか、選任が要る台数かは判定しない。
 */
export class DrivingManagerEntity {
  readonly id
  readonly baseRevision
  readonly role
  readonly employeeId
  readonly homeBase
  readonly startsOn
  readonly endsOn
  readonly appointmentNotice
  readonly dismissalNotice
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.role = props.role
    this.employeeId = props.employeeId
    this.homeBase = props.homeBase
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.appointmentNotice = props.appointmentNotice
    this.dismissalNotice = props.dismissalNotice
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: DrivingManagerChangeValue): DrivingManagerEntity {
    return new DrivingManagerEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      role: command.role,
      employeeId: command.employee_id,
      homeBase: command.home_base,
      startsOn: command.starts_on,
      endsOn: command.ends_on,
      appointmentNotice: command.appointment_notice,
      dismissalNotice: command.dismissal_notice,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: DrivingManagerChangeValue,
    context: RecordContext,
  ): DrivingManagerEntity | ApplicationError {
    return DrivingManagerEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: DrivingManagerChangeValue,
    context: RecordContext,
  ): DrivingManagerEntity | ApplicationError {
    return DrivingManagerEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 選任の日に当てる規則の版。無ければ null。 */
  get rule() {
    return DrivingManagerEntity.ruleOn(this.startsOn)
  }

  /** 選任の届出の期限の目安。届け出たかと期限を過ぎたかは判定しない。当てる規則が無ければ null。 */
  get appointmentNoticeDueOn() {
    return DrivingManagerEntity.noticeDueOn(this.startsOn, this.rule)
  }

  /** 解任の届出の期限の目安。解任の日が無いか、当てる規則が無ければ null。 */
  get dismissalNoticeDueOn() {
    return this.endsOn === null
      ? null
      : DrivingManagerEntity.noticeDueOn(this.endsOn, DrivingManagerEntity.ruleOn(this.endsOn))
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: DrivingManagerChangeValue) {
    return sameJson(this, DrivingManagerEntity.from(command))
  }

  private static ruleOn(day: string) {
    return (
      MANAGER_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= day) &&
          (version.ends_on === null || day <= version.ends_on),
      ) ?? null
    )
  }

  /** 選任か解任の日を数えず、規則の日数を足した日。 */
  private static noticeDueOn(day: string, rule: DrivingManagerRuleVersion | null) {
    if (rule === null) {
      return null
    }

    const value = new Date(`${day}T00:00:00Z`)

    value.setUTCDate(value.getUTCDate() + rule.notice_within_days)

    return value.toISOString().slice(0, 10)
  }

  private static advance(
    previous: DrivingManagerEntity | null,
    command: DrivingManagerChangeValue,
    context: RecordContext,
  ): DrivingManagerEntity | ApplicationError {
    if (!previous && (command.status !== "designated" || command.reason !== null)) {
      return new ConflictError("driving_manager_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("driving_manager_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("driving_manager_voided")
    }

    if (
      previous &&
      (previous.role !== command.role ||
        previous.employeeId !== command.employee_id ||
        previous.homeBase !== command.home_base)
    ) {
      return new ConflictError("driving_manager_fixed")
    }

    const notices = [command.appointment_notice, command.dismissal_notice].flatMap((notice) =>
      notice ? [notice.notified_on] : [],
    )

    if (command.starts_on > context.today || notices.some((day) => day > context.today)) {
      return new ConflictError("driving_manager_in_future")
    }

    return DrivingManagerEntity.from(command)
  }
}
