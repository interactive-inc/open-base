import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanReportChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-report-change.value"
import type { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

/** 報告する人と日、報告する工程の最新の版。訂正で工程を移すときは移す先の工程。 */
type Reporting = Readonly<{
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  phase: PlanPhaseEntity
}>

type Props = Readonly<{
  version: PlanReportChangeValue
  /** 工程を置いた案件。記録した後は変えない。 */
  projectId: string
  /** 報告した従業員。記録した後は変えない。 */
  reporterId: string
}>

/**
 * 担当者の日々の作業報告の版。記録は工程の今の担当者が、今日までの日について行う。訂正と取消は報告した本人だけが行い、
 * 報告の日は変えない。訂正は報告を同じ案件の別の工程へ移せ、移す先は本人が今担当する有効な工程に限る。取り消した報告
 * には版を足さず、取消は工程も内容も変えない。
 */
export class PlanReportEntity {
  readonly version
  readonly projectId
  readonly reporterId

  constructor(props: Props) {
    this.version = props.version
    this.projectId = props.projectId
    this.reporterId = props.reporterId
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(
    command: PlanReportChangeValue,
    reporting: Reporting,
  ): PlanReportEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("plan_report_revision_conflict")
    }

    if (command.action !== "record" || reporting.phase.id !== command.phase_id) {
      return new ConflictError("invalid_plan_report_transition")
    }

    const refused = PlanReportEntity.refuseReporting(reporting)

    if (refused) {
      return refused
    }

    if (command.reported_on > reporting.today) {
      return new ConflictError("plan_report_in_future")
    }

    return new PlanReportEntity({
      version: command,
      projectId: reporting.phase.version.project_id,
      reporterId: reporting.employeeId,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "void" ? "void" : "recorded"
  }

  /** 次の版。 */
  change(
    command: PlanReportChangeValue,
    reporting: Reporting,
  ): PlanReportEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("plan_report_revision_conflict")
    }

    if (this.reporterId !== reporting.employeeId) {
      return new ConflictError("plan_reporter_required")
    }

    if (this.status !== "recorded") {
      return new ConflictError("plan_report_void")
    }

    const isMoved = command.phase_id !== this.version.phase_id

    if (
      command.id !== this.id ||
      command.action === "record" ||
      command.reported_on !== this.version.reported_on ||
      (command.action === "void" &&
        (isMoved ||
          command.minutes !== this.version.minutes ||
          command.work !== this.version.work ||
          command.issues !== this.version.issues))
    ) {
      return new ConflictError("invalid_plan_report_transition")
    }

    if (isMoved) {
      if (
        reporting.phase.id !== command.phase_id ||
        reporting.phase.version.project_id !== this.projectId
      ) {
        return new ConflictError("invalid_plan_report_transition")
      }

      const refused = PlanReportEntity.refuseReporting(reporting)

      if (refused) {
        return refused
      }
    }

    return new PlanReportEntity({
      version: command,
      projectId: this.projectId,
      reporterId: this.reporterId,
    })
  }

  /** 報告できるのは、有効な工程の今の担当者だけにする。 */
  private static refuseReporting(reporting: Reporting): ConflictError | null {
    if (reporting.phase.status !== "active") {
      return new ConflictError("plan_phase_cancelled")
    }

    return reporting.phase.version.assignee_id === reporting.employeeId
      ? null
      : new ConflictError("plan_reporter_not_assigned")
  }
}
