import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecordEmployeeRecovery } from "@open-base/core/company/personnel/application/record-employee-recovery"
import { EmployeeRecoveryRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-recovery.repository"
import { ReadRecoveryTarget } from "@open-base/core/company/personnel/interface/queries/read-recovery-target"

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

  retired: boolean
  ownerActive: boolean
}>

export class SaveEmployeeRecovery {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const reader = new ReadRecoveryTarget(this.c)

    const current = props.retired
      ? await reader.execute({ employeeId: props.employee_id, today: props.today })
      : null

    const record = new RecordEmployeeRecovery(this.c, {
      employeeRecoveryRepository: new EmployeeRecoveryRepository(this.c),
    })

    return record.execute({ ...props, current })
  }
}
