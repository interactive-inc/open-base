import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmployeeRecoveryRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-recovery.repository"
import { ReadRecoveryTarget } from "@open-base/core/company/personnel/interface/queries/read-recovery-target"

type Props = Readonly<{
  employeeId: string
  today: string
  retired: boolean
  before: number | undefined
}>

export class ReadEmployeeRecovery {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const scopeTarget = props.retired
      ? await new ReadRecoveryTarget(this.c).execute({
          employeeId: props.employeeId,
          today: props.today,
        })
      : null

    const target = scopeTarget
      ? {
          employment_id: scopeTarget.employment_id,
          employment_revision: scopeTarget.employment_revision,
          ends_on: scopeTarget.ends_on,
        }
      : null

    const repository = new EmployeeRecoveryRepository(this.c)
    const history = await repository.list(props.employeeId, props.before, 20)

    const latest = props.before
      ? (await repository.list(props.employeeId, undefined, 1))[0]
      : history[0]

    const current =
      latest &&
      target &&
      latest.target.employment_id === target.employment_id &&
      latest.target.employment_revision === target.employment_revision &&
      latest.target.ends_on === target.ends_on
        ? latest
        : null

    const allChecked =
      current !== null &&
      Object.values(current.checks).every(
        (step) =>
          step.status !== "pending" &&
          step.completed_on !== null &&
          step.completed_on <= props.today,
      )

    return {
      target,
      current,
      history,
      revision: latest?.revision ?? 0,
      allChecked,
      next: history.length === 20 ? history.at(-1)?.revision : null,
    }
  }
}
