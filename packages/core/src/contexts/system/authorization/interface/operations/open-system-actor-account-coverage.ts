import { SystemActorAccountCoverageAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-actor-account-coverage.adapter"

export type SystemActorAccountCoveragePort = Pick<
  SystemActorAccountCoverageAdapter,
  "check" | "prepare"
>

export function openSystemActorAccountCoverage(
  ...args: ConstructorParameters<typeof SystemActorAccountCoverageAdapter>
): SystemActorAccountCoveragePort {
  const target = new SystemActorAccountCoverageAdapter(...args)
  return Object.freeze({
    check: target.check.bind(target),
    prepare: target.prepare.bind(target),
  })
}
