import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevalidateCompanyProcedureExecutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/revalidate-company-procedure-execution.adapter"

export type RevalidateCompanyProcedureExecutionPort = Readonly<{
  prepare: RevalidateCompanyProcedureExecutionAdapter["prepare"]
}>

export const OpenRevalidateCompanyProcedureExecution: new (
  c: Context,
) => RevalidateCompanyProcedureExecutionPort = RevalidateCompanyProcedureExecutionAdapter
