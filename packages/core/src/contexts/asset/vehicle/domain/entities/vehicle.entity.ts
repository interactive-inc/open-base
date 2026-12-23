import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: VehicleChangeValue
}>

/**
 * 社用車の版。最初の版は使用中か一時的に使わない状態の登録で始める。社用車は危険度の低い記録なので、どの版も理由を
 * 省ける。種類は変えず、手放した車両には版を足さない。版の効く日は会社の今日より後にしない。満了の日が過ぎているかは
 * 判定しない。
 */
export class VehicleEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(
    command: VehicleChangeValue,
    context: Readonly<{ today: string }>,
  ): VehicleEntity | ApplicationError {
    if (command.status === "disposed") {
      return new ConflictError("vehicle_first_revision_invalid")
    }

    if (command.effective_on > context.today) {
      return new ConflictError("vehicle_effective_in_future")
    }

    return new VehicleEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  change(
    command: VehicleChangeValue,
    context: Readonly<{ today: string }>,
  ): VehicleEntity | ApplicationError {
    if (this.version.status === "disposed") {
      return new ConflictError("vehicle_disposed")
    }

    if (command.kind !== this.version.kind) {
      return new ConflictError("vehicle_kind_fixed")
    }

    if (command.effective_on > context.today) {
      return new ConflictError("vehicle_effective_in_future")
    }

    return new VehicleEntity({ version: command })
  }
}
