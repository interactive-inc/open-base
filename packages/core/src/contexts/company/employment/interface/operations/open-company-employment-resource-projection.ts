import { CompanyEmploymentResourceProjectionAdapter } from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-projection.adapter"

export type CompanyEmploymentResourceProjectionPort = Pick<
  CompanyEmploymentResourceProjectionAdapter,
  "prepare"
>

export function openCompanyEmploymentResourceProjection(
  ...args: ConstructorParameters<typeof CompanyEmploymentResourceProjectionAdapter>
): CompanyEmploymentResourceProjectionPort {
  const target = new CompanyEmploymentResourceProjectionAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
