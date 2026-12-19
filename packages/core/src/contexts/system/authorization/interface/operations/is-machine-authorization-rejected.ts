import { SystemMachineOperationAuthorizationAdapter } from "@/contexts/system/authorization/infrastructure/adapters/iam/system-machine-operation-authorization.adapter"

export function isMachineAuthorizationRejected(cause: unknown) {
  return SystemMachineOperationAuthorizationAdapter.rejected(cause)
}
