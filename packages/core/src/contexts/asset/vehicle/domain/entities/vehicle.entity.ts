import { vehicleSchema, type Vehicle } from "@open-base/core/asset/vehicle/domain/vehicle-command"

export type VehicleFailure =
  | "vehicle_first_revision_invalid"
  | "vehicle_reason_required"
  | "vehicle_disposed"
  | "vehicle_kind_fixed"
  | "vehicle_effective_in_future"

/**
 * 社用車の版。最初の版は使用中か一時的に使わない状態の登録で、理由を持たない。二つ目からの版は理由を持つ。種類は
 * 変えず、手放した車両には版を足さない。版の効く日は会社の今日より後にしない。満了の日が過ぎているかは判定しない。
 */
export class VehicleEntity {
  private constructor(readonly snapshot: Readonly<Vehicle>) {
    Object.freeze(this)
  }

  static change(
    previous: Vehicle | null,
    input: Vehicle,
    context: Readonly<{ today: string }>,
  ): VehicleEntity | VehicleFailure {
    const next = Object.freeze(vehicleSchema.parse(input))
    if (!previous && (next.status === "disposed" || next.reason !== null))
      return "vehicle_first_revision_invalid"
    if (previous && next.reason === null) return "vehicle_reason_required"
    if (previous?.status === "disposed") return "vehicle_disposed"
    if (previous && previous.kind !== next.kind) return "vehicle_kind_fixed"
    if (next.effective_on > context.today) return "vehicle_effective_in_future"
    return new VehicleEntity(next)
  }
}
