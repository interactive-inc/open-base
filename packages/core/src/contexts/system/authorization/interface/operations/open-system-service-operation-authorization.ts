import { SystemServiceOperationAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-service-operation-authorization.adapter"

export type SystemServiceOperationAuthorizationPort = Pick<
  SystemServiceOperationAuthorizationAdapter,
  "prepare"
>

export function openSystemServiceOperationAuthorization(
  ...args: ConstructorParameters<typeof SystemServiceOperationAuthorizationAdapter>
): SystemServiceOperationAuthorizationPort {
  const target = new SystemServiceOperationAuthorizationAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
