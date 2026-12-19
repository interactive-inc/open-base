import { CompanyEmploymentResourceHistoryAdapter } from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-history.adapter"

export type CompanyEmploymentResourceHistoryPort = Pick<
  CompanyEmploymentResourceHistoryAdapter,
  "read"
>

export function openCompanyEmploymentResourceHistory(
  ...args: ConstructorParameters<typeof CompanyEmploymentResourceHistoryAdapter>
): CompanyEmploymentResourceHistoryPort {
  const target = new CompanyEmploymentResourceHistoryAdapter(...args)
  return Object.freeze({
    read: target.read.bind(target),
  })
}
