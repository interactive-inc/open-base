import { ListSystemPermissionHolderAccountsAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/list-system-permission-holder-accounts.adapter"

export function listSystemPermissionHolderAccounts(
  context: ConstructorParameters<typeof ListSystemPermissionHolderAccountsAdapter>[0],
  ...input: Parameters<ListSystemPermissionHolderAccountsAdapter["list"]>
): ReturnType<ListSystemPermissionHolderAccountsAdapter["list"]> {
  return new ListSystemPermissionHolderAccountsAdapter(context).list(...input)
}
