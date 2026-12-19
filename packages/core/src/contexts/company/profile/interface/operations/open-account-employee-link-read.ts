import { AccountEmployeeLinkReadAdapter } from "@open-base/core/company/profile/infrastructure/adapters/workforce/account-employee-link-read.adapter"

export type AccountEmployeeLinkReadPort = Pick<AccountEmployeeLinkReadAdapter, "find">

export function openAccountEmployeeLinkRead(
  ...args: ConstructorParameters<typeof AccountEmployeeLinkReadAdapter>
): AccountEmployeeLinkReadPort {
  const target = new AccountEmployeeLinkReadAdapter(...args)
  return Object.freeze({
    find: target.find.bind(target),
  })
}
