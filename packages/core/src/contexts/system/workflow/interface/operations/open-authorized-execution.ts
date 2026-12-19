import { SystemD1AuthorizedExecutionAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-authorized-execution.adapter"

export type AuthorizedExecutionPort = Pick<SystemD1AuthorizedExecutionAdapter, "execute">

export function openAuthorizedExecution(
  ...args: ConstructorParameters<typeof SystemD1AuthorizedExecutionAdapter>
): AuthorizedExecutionPort {
  const target = new SystemD1AuthorizedExecutionAdapter(...args)
  return Object.freeze({
    execute: target.execute.bind(target),
  })
}
