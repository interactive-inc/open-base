import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PayrollResultRepository } from "@open-base/core/accounting/payroll/infrastructure/repositories/payroll-result.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PayrollResultChangeValue } from "@open-base/core/accounting/payroll/domain/values/payroll-result-change.value"
import { PayrollResultEntity } from "@open-base/core/accounting/payroll/domain/entities/payroll-result.entity"

type Deps = Readonly<{ payrollResultRepository: PayrollResultRepository }>

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  kind: "salary" | "bonus" | "other"
  period: { starts_on: string; ends_on: string }
  paid_on: string
  source: { name: string; reference: string | null }
  attendance: {
    work_days_hundredths: number
    work_minutes: number
    overtime_minutes: number
    holiday_minutes: number
    night_minutes: number
  } | null
  earnings: { name: string; amount_yen: number }[]
  deductions: { name: string; amount_yen: number }[]
  employer_costs: { name: string; amount_yen: number }[]
  gross_yen: number
  deductions_yen: number
  net_yen: number
  status: "recorded" | "voided"
  reason: string
  key: string
  /** 従業員が従業員台帳にいるか。退職した人も含む。 */
  isEmployeeKnown: boolean
}>

/**
 * 給与の結果の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。同じ従業員の、同じ種類、期間、支給日の
 * 結果は一つだけにし、外の仕組みからの二重の取り込みに気づけるようにする。
 */
export class RecordPayrollResult {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PayrollResultChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      employee_id: props.employee_id,
      kind: props.kind,
      period: props.period,
      paid_on: props.paid_on,
      source: props.source,
      attendance: props.attendance,
      earnings: props.earnings,
      deductions: props.deductions,
      employer_costs: props.employer_costs,
      gross_yen: props.gross_yen,
      deductions_yen: props.deductions_yen,
      net_yen: props.net_yen,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.payrollResultRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("payroll_result_revision_conflict")
    }

    if (!loaded.latest && !props.isEmployeeKnown) {
      return new ConflictError("payroll_result_employee_unavailable")
    }

    const result = loaded.latest ? loaded.latest.change(command) : PayrollResultEntity.open(command)

    if (result instanceof ApplicationError) {
      return result
    }

    if (
      command.status === "recorded" &&
      (await this.deps.payrollResultRepository.isPaymentTaken(command))
    ) {
      return new ConflictError("payroll_result_duplicate")
    }

    return this.deps.payrollResultRepository.save(result, props.key)
  }
}
