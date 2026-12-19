import { SystemTaskApprovalGuardAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-task-approval-guard.adapter"

export type TaskApprovalGuardPort = Pick<SystemTaskApprovalGuardAdapter, "prepare">

export function openTaskApprovalGuard(
  ...args: ConstructorParameters<typeof SystemTaskApprovalGuardAdapter>
): TaskApprovalGuardPort {
  const target = new SystemTaskApprovalGuardAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
