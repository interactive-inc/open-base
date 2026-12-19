import { LedgerReaderAdapter } from "@/contexts/company/ledger/infrastructure/adapters/ledger-reader.adapter"

export type CompanyResourcesPort = Pick<
  LedgerReaderAdapter,
  | "findMany"
  | "findReferencePeriods"
  | "findEmploymentDependentHistory"
  | "findReportingRelationHistory"
>

export function openCompanyResources(
  ...args: ConstructorParameters<typeof LedgerReaderAdapter>
): CompanyResourcesPort {
  const target = new LedgerReaderAdapter(...args)
  return Object.freeze({
    findReferencePeriods: target.findReferencePeriods.bind(target),
    findMany: target.findMany.bind(target),
    findEmploymentDependentHistory: target.findEmploymentDependentHistory.bind(target),
    findReportingRelationHistory: target.findReportingRelationHistory.bind(target),
  })
}
