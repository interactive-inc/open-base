import { SystemHumanOperationAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-human-operation-authorization.adapter"

export type SystemHumanOperationAuthorizationPort = Pick<
  SystemHumanOperationAuthorizationAdapter,
  "prepare"
>

export function openSystemHumanOperationAuthorization(
  ...args: ConstructorParameters<typeof SystemHumanOperationAuthorizationAdapter>
): SystemHumanOperationAuthorizationPort {
  const target = new SystemHumanOperationAuthorizationAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
