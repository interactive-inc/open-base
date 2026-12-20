import { z } from "zod"
import {
  licenseCommandSchema,
  type LicenseCommand,
} from "@open-base/core/asset/license/domain/license-command"

export const licenseSnapshotSchema = licenseCommandSchema.extend({
  status: z.enum(["active", "ended"]),
})
export type LicenseSnapshot = z.infer<typeof licenseSnapshotSchema>

export type LicenseFailure =
  | "license_revision_conflict"
  | "license_ended"
  | "invalid_license_transition"
  | "license_seats_below_assigned"
  | "license_assignments_remaining"

/** 版を足す時点の割当の状況。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
export type LicenseUsage = Readonly<{ assigned: number }>

const sameContract = (left: LicenseCommand["contract"], right: LicenseCommand["contract"]) =>
  JSON.stringify(left) === JSON.stringify(right)

/**
 * ソフトウェアの契約の版。席数は割当の数を下回れず、割当が残る契約は終了できない。終了した契約には版を足さない。
 */
export class LicenseEntity {
  private constructor(
    readonly snapshot: Readonly<LicenseSnapshot>,
    /** 新しく参照する契約の版を、保存と同じバッチで確かめるか。 */
    readonly checksContract: boolean,
    /** 担当者が今日在籍しているかを確かめるか。 */
    readonly checksOwner: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: LicenseSnapshot | null,
    input: LicenseCommand,
    usage: LicenseUsage,
  ): LicenseEntity | LicenseFailure {
    const next = licenseCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "license_revision_conflict"
    if (previous?.status === "ended") return "license_ended"
    if (!previous) {
      if (next.action !== "register") return "invalid_license_transition"
    } else {
      if (previous.id !== next.id || next.action === "register") return "invalid_license_transition"
      if (next.action === "end") {
        const { action: _a, reason: _r, expected_revision: _e, ...kept } = next
        const { action: _pa, reason: _pr, expected_revision: _pe, status: _s, ...before } = previous
        if (JSON.stringify(kept) !== JSON.stringify(before)) return "invalid_license_transition"
        if (usage.assigned > 0) return "license_assignments_remaining"
      }
    }
    if (next.seats < usage.assigned) return "license_seats_below_assigned"
    const checksContract =
      next.action !== "end" &&
      next.contract !== null &&
      (!previous || !sameContract(previous.contract, next.contract))
    const checksOwner = next.action !== "end" && previous?.owner_id !== next.owner_id
    return new LicenseEntity(
      Object.freeze({ ...next, status: next.action === "end" ? "ended" : "active" }),
      checksContract,
      checksOwner,
    )
  }
}
