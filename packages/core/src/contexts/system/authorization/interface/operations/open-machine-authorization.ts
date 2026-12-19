import { SystemMachineOperationAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-machine-operation-authorization.adapter"

export type MachineAuthorizationPort = Pick<SystemMachineOperationAuthorizationAdapter, "prepare">

export function openMachineAuthorization(
  ...args: ConstructorParameters<typeof SystemMachineOperationAuthorizationAdapter>
): MachineAuthorizationPort {
  const target = new SystemMachineOperationAuthorizationAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
