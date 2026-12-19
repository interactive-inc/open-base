import { CompanyAccountEmployeeLinksReadAdapter } from "@open-base/core/company/profile/infrastructure/adapters/workforce/company-account-employee-links-read.adapter"

export type CompanyAccountEmployeeLinksReadPort = Pick<
  CompanyAccountEmployeeLinksReadAdapter,
  "findMany"
>

export function openCompanyAccountEmployeeLinksRead(
  ...args: ConstructorParameters<typeof CompanyAccountEmployeeLinksReadAdapter>
): CompanyAccountEmployeeLinksReadPort {
  const target = new CompanyAccountEmployeeLinksReadAdapter(...args)
  return Object.freeze({
    findMany: target.findMany.bind(target),
  })
}
