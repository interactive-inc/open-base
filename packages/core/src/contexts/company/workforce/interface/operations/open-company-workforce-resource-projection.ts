import { CompanyWorkforceResourceProjectionAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/company-workforce-resource-projection.adapter"

export type CompanyWorkforceResourceProjectionPort = Pick<
  CompanyWorkforceResourceProjectionAdapter,
  "prepare"
>

export function openCompanyWorkforceResourceProjection(
  ...args: ConstructorParameters<typeof CompanyWorkforceResourceProjectionAdapter>
): CompanyWorkforceResourceProjectionPort {
  const target = new CompanyWorkforceResourceProjectionAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
