import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { LeaveGrantRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave-grant.repository"
import { sameJson, omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeaveGrantEntity } from "@open-base/core/attendance/leave/domain/entities/leave-grant.entity"

type Deps = Readonly<{ grants: LeaveGrantRepository }>
type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  category: "annual" | "special" | "other"
  unit: "day" | "hour"
  amount: number
  granted_on: string
  expires_on: string
  carryover: Readonly<{ limit: number; expires_on: string }> | null
  annual_basis?: Readonly<{
    kind: "statutory" | "additional"
    base_date: string
    hourly?: Readonly<{ hours_per_day: number; allocated_hours: number; agreement: string }>
  }>
  policy_version: string
  reference: string
  key: string
  zone: string
  isEmployeeKnown: boolean
}>

/** 別の従業員への付与。過去分を直す場合も、既に消化した実績と両立する版だけを足す。 */
export class RecordLeaveGrant {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.employee_id === this.c.var.revisions.employeeId) {
      return new ForbiddenError("leave_self_grant_forbidden")
    }

    const loaded = await this.deps.grants.load(props.id, props.key)

    const grant = new LeaveGrantEntity({
      ...omitKeys(props, ["key", "zone", "isEmployeeKnown"]),
      time_zone: loaded.latest?.time_zone ?? props.zone,
    })

    if (loaded.replay) {
      return sameJson(loaded.replay, grant)
        ? { id: grant.id, revision: grant.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!props.isEmployeeKnown) {
      return new NotFoundError("leave_employee_not_found")
    }

    if (!grant.follows(loaded.latest)) {
      return new ConflictError("invalid_leave_grant_revision")
    }

    return this.deps.grants.save(grant, props.key)
  }
}
