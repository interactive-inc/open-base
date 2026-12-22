import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"

type Props = Readonly<{
  id: string
  expectedRevision: number
  registrationNumber: string
  kind: "automobile" | "large_motorcycle" | "standard_motorcycle" | "moped"
  name: string
  capacity: number
  homeBase: string
  holding: "other" | "owned" | "leased"
  holdingReference: string | null
  inspectionExpiresOn: string | null
  compulsoryInsuranceExpiresOn: string | null
  voluntaryInsuranceExpiresOn: string | null
  status: "disposed" | "in_service" | "out_of_service"
  effectiveOn: string
  reason: string | null
}>

/**
 * 社用車の版。最初の版は使用中か一時的に使わない状態の登録で始める。社用車は危険度の低い記録なので、どの版も理由を
 * 省ける。種類は変えず、手放した車両には版を足さない。版の効く日は会社の今日より後にしない。満了の日が過ぎているかは
 * 判定しない。
 */
export class VehicleEntity {
  readonly id
  readonly expectedRevision
  readonly registrationNumber
  readonly kind
  readonly name
  readonly capacity
  readonly homeBase
  readonly holding
  readonly holdingReference
  readonly inspectionExpiresOn
  readonly compulsoryInsuranceExpiresOn
  readonly voluntaryInsuranceExpiresOn
  readonly status
  readonly effectiveOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.registrationNumber = props.registrationNumber
    this.kind = props.kind
    this.name = props.name
    this.capacity = props.capacity
    this.homeBase = props.homeBase
    this.holding = props.holding
    this.holdingReference = props.holdingReference
    this.inspectionExpiresOn = props.inspectionExpiresOn
    this.compulsoryInsuranceExpiresOn = props.compulsoryInsuranceExpiresOn
    this.voluntaryInsuranceExpiresOn = props.voluntaryInsuranceExpiresOn
    this.status = props.status
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: VehicleChangeValue | null,
    input: VehicleChangeValue,
    context: Readonly<{ today: string }>,
  ): VehicleEntity | ApplicationError {
    const next = new VehicleChangeValue(input)

    if (!previous && next.status === "disposed") {
      return new ConflictError("vehicle_first_revision_invalid")
    }

    if (previous?.status === "disposed") {
      return new ConflictError("vehicle_disposed")
    }

    if (previous && previous.kind !== next.kind) {
      return new ConflictError("vehicle_kind_fixed")
    }

    if (next.effective_on > context.today) {
      return new ConflictError("vehicle_effective_in_future")
    }

    return new VehicleEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      registrationNumber: next.registration_number,
      kind: next.kind,
      name: next.name,
      capacity: next.capacity,
      homeBase: next.home_base,
      holding: next.holding,
      holdingReference: next.holding_reference,
      inspectionExpiresOn: next.inspection_expires_on,
      compulsoryInsuranceExpiresOn: next.compulsory_insurance_expires_on,
      voluntaryInsuranceExpiresOn: next.voluntary_insurance_expires_on,
      status: next.status,
      effectiveOn: next.effective_on,
      reason: next.reason,
    })
  }
}
