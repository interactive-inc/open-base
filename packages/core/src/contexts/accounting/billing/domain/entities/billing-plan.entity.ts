import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"

type Props = Readonly<{ version: BillingPlanChangeValue }>

/**
 * 請求の予定の一件。元の記録と相手は最初の版から変えない。取り消していない回の合計は総額を超えない。請求済みの回は、請求前に
 * 戻すまで変えない。一度足した回は外さず、要らなくなれば取り消す。番号で回を指す記録が、後から別の回を指さないようにするため。
 * 請求した日は記録する日より後にしない。先の日を受けると、まだ出していない請求を、請求済みに数えるため。
 */
export class BillingPlanEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。途中から記録する取引のために、請求済みの回を含めてよい。 */
  static open(command: BillingPlanChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("billing_plan_revision_conflict")
    }

    if (command.change.type !== "planned") {
      return new ConflictError("invalid_billing_plan_transition")
    }

    return BillingPlanEntity.accept(command, today)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 請求済みの回の合計。 */
  get billedMinor() {
    return (this.version.billed?.lines ?? []).reduce((sum, line) => sum + line.amount_minor, 0)
  }

  /** 総額のうち、まだどの回にも割り振っていない額。取り消した回の額は、割り振っていない額に戻る。 */
  get unscheduledMinor() {
    return this.version.total_minor - Number(this.version.scheduledTotal)
  }

  /** 総額の全部を請求し終えたか。請求前の回が残っていれば、額が0でも偽。 */
  get isFullyBilled() {
    return (
      this.version.billed !== null &&
      this.unscheduledMinor === 0 &&
      this.version.lines.every((line) => line.status !== "planned")
    )
  }

  /** 次の版。 */
  change(command: BillingPlanChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("billing_plan_revision_conflict")
    }

    if (!command.hasSameOrigin(this.version)) {
      return new ConflictError("billing_plan_origin_fixed")
    }

    return this.checkLines(command) ?? BillingPlanEntity.accept(command, today)
  }

  /** 回の変え方が、版の種類（`change`）に合うか。合わなければ断る理由を返す。 */
  private checkLines(command: BillingPlanChangeValue) {
    switch (command.change.type) {
      case "planned":
        return new ConflictError("invalid_billing_plan_transition")
      case "revised":
        if (!sameJson(command.billed, this.version.billed)) {
          return new ConflictError("billing_plan_billed_line_fixed")
        }

        return command.hasLinesOf(this.version)
          ? null
          : new ConflictError("billing_plan_line_missing")
      case "billed":
        return command.isMoveOf(this.version, "planned", "billed")
          ? null
          : new ConflictError("invalid_billing_plan_transition")
      case "reopened":
        return command.isMoveOf(this.version, "billed", "planned")
          ? null
          : new ConflictError("invalid_billing_plan_transition")
    }
  }

  private static accept(command: BillingPlanChangeValue, today: string) {
    if (command.isBilledAfter(today)) {
      return new ConflictError("billing_plan_billed_in_future")
    }

    if (command.scheduledTotal > BigInt(command.total_minor)) {
      return new ConflictError("billing_plan_total_exceeded")
    }

    return new BillingPlanEntity({ version: command })
  }
}
