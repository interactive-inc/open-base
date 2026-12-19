import { RevalidateCompanyProcedureExecutionAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/revalidate-company-procedure-execution.adapter"

export type RevalidateCompanyProcedureExecutionPort = Pick<
  RevalidateCompanyProcedureExecutionAdapter,
  "prepare"
>

export function openRevalidateCompanyProcedureExecution(
  ...args: ConstructorParameters<typeof RevalidateCompanyProcedureExecutionAdapter>
): RevalidateCompanyProcedureExecutionPort {
  const target = new RevalidateCompanyProcedureExecutionAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
