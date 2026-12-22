import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"
import { licenseChange } from "@open-base/core/asset/license/lib/license-constraints"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

export const licenseSnapshotSchema = licenseChange.extend({
  status: z.enum(["active", "ended"]),
})
export type LicenseSnapshot = z.infer<typeof licenseSnapshotSchema>

/** 版を足す時点の割当の状況。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
type LicenseUsage = Readonly<{ assigned: number }>

const sameContract = (
  left: LicenseChangeValue["contract"],
  right: LicenseChangeValue["contract"],
) => JSON.stringify(left) === JSON.stringify(right)

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  unit: string
  seats: number
  renewsOn: string | null
  ownerId: string
  contract: { id: string; revision: number; counterparty_id: string } | null
  action: "register" | "amend" | "end"
  status: "active" | "ended"
  reason: string | undefined
  checksContract: boolean
  checksOwner: boolean
}>

/**
 * ソフトウェアの契約の版。席数は割当の数を下回れず、割当が残る契約は終了できない。終了した契約には版を足さない。
 */
export class LicenseEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly unit
  readonly seats
  readonly renewsOn
  readonly ownerId
  readonly contract
  readonly action
  readonly status
  readonly reason
  readonly checksContract
  readonly checksOwner

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.unit = props.unit
    this.seats = props.seats
    this.renewsOn = props.renewsOn
    this.ownerId = props.ownerId
    this.contract = props.contract
    this.action = props.action
    this.status = props.status
    this.reason = props.reason
    this.checksContract = props.checksContract
    this.checksOwner = props.checksOwner
    Object.freeze(this)
  }

  static change(
    previous: LicenseSnapshot | null,
    input: LicenseChangeValue,
    usage: LicenseUsage,
  ): LicenseEntity | ApplicationError {
    const next = new LicenseChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("license_revision_conflict")
    }

    if (previous?.status === "ended") {
      return new ConflictError("license_ended")
    }

    if (!previous) {
      if (next.action !== "register") {
        return new ConflictError("invalid_license_transition")
      }
    } else {
      if (previous.id !== next.id || next.action === "register") {
        return new ConflictError("invalid_license_transition")
      }

      if (next.action === "end") {
        const kept = omitKeys(next, ["action", "reason", "expected_revision"])
        const before = omitKeys(previous, ["action", "reason", "expected_revision", "status"])

        if (JSON.stringify(kept) !== JSON.stringify(before)) {
          return new ConflictError("invalid_license_transition")
        }

        if (usage.assigned > 0) {
          return new ConflictError("license_assignments_remaining")
        }
      }
    }

    if (next.seats < usage.assigned) {
      return new ConflictError("license_seats_below_assigned")
    }

    const checksContract =
      next.action !== "end" &&
      next.contract !== null &&
      (!previous || !sameContract(previous.contract, next.contract))

    const checksOwner = next.action !== "end" && previous?.owner_id !== next.owner_id

    const fields: Readonly<LicenseSnapshot> = Object.freeze({
      id: next.id,
      expected_revision: next.expected_revision,
      name: next.name,
      unit: next.unit,
      seats: next.seats,
      renews_on: next.renews_on,
      owner_id: next.owner_id,
      contract: next.contract,
      action: next.action,
      ...(next.reason === undefined ? {} : { reason: next.reason }),
      status: next.action === "end" ? "ended" : "active",
    })

    return new LicenseEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      name: fields.name,
      unit: fields.unit,
      seats: fields.seats,
      renewsOn: fields.renews_on,
      ownerId: fields.owner_id,
      contract: fields.contract,
      action: fields.action,
      status: fields.status,
      reason: fields.reason,
      checksContract,
      checksOwner,
    })
  }
}
