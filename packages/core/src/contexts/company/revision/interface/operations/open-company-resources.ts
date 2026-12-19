import { CompanyRevisionReaderAdapter } from "@open-base/core/company/revision/infrastructure/adapters/company-revision-reader.adapter"

export type CompanyResourcesPort = Pick<
  CompanyRevisionReaderAdapter,
  | "findMany"
  | "findReferencePeriods"
  | "findEmploymentDependentHistory"
  | "findReportingRelationHistory"
>

export function openCompanyResources(
  ...args: ConstructorParameters<typeof CompanyRevisionReaderAdapter>
): CompanyResourcesPort {
  const target = new CompanyRevisionReaderAdapter(...args)
  return Object.freeze({
    findReferencePeriods: target.findReferencePeriods.bind(target),
    findMany: target.findMany.bind(target),
    findEmploymentDependentHistory: target.findEmploymentDependentHistory.bind(target),
    findReportingRelationHistory: target.findReportingRelationHistory.bind(target),
  })
}
