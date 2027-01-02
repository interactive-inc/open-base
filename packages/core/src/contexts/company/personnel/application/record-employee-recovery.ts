import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmployeeRecoveryEntity } from "@open-base/core/company/personnel/domain/entities/employee-recovery.entity"
import type { EmployeeRecoveryRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-recovery.repository"

type Step = Readonly<{
  status: "pending" | "done" | "not_applicable"
  completed_on: string | null
  reference: string | null
}>
type Props = Readonly<{
  employee_id: string
  expected_revision: number
  target: { employment_id: string; employment_revision: number; ends_on: string }
  owner_employee_id: string
  checks: { external_access: Step; property: Step; handover: Step; other: Step }
  reason: string
  today: string
  key: string
  current: {
    employment_id: string
    employment_revision: number
    starts_on: string
    ends_on: string
    company_revision: number
  } | null
  ownerActive: boolean
}>
type Deps = Readonly<{ employeeRecoveryRepository: EmployeeRecoveryRepository }>

export class RecordEmployeeRecovery {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const record = new EmployeeRecoveryEntity({
      id: props.employee_id,
      companyRevision: props.current?.company_revision ?? null,
      expected_revision: props.expected_revision,
      target: props.target,
      owner_employee_id: props.owner_employee_id,
      checks: props.checks,
      reason: props.reason,
    })

    const loaded = await this.deps.employeeRecoveryRepository.load(props.employee_id, props.key)

    if (loaded.replay) {
      return record.matches(loaded.replay.snapshot_json)
        ? { id: props.employee_id, revision: props.expected_revision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.current?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("employee_recovery_revision_conflict")
    }

    const refused = record.refusal(props.current, props.today)

    if (refused || !props.current) {
      return refused ?? new ConflictError("employee_recovery_target_changed")
    }

    if (!props.ownerActive) {
      return new ConflictError("employee_recovery_owner_unavailable")
    }

    return this.deps.employeeRecoveryRepository.save(record, props.key)
  }
}
