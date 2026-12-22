import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemTaskApprovalGuardAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-task-approval-guard.adapter"

export const OpenTaskApprovalGuard: new (c: Context) => {
  readonly withAuthorization: SystemTaskApprovalGuardAdapter["withAuthorization"]
} = SystemTaskApprovalGuardAdapter
