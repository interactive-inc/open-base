import { CompanyAssignmentResourceHistoryAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/company-assignment-resource-history.adapter"

export type CompanyAssignmentResourceHistoryPort = Pick<
  CompanyAssignmentResourceHistoryAdapter,
  "read"
>

export function openCompanyAssignmentResourceHistory(
  ...args: ConstructorParameters<typeof CompanyAssignmentResourceHistoryAdapter>
): CompanyAssignmentResourceHistoryPort {
  const target = new CompanyAssignmentResourceHistoryAdapter(...args)
  return Object.freeze({
    read: target.read.bind(target),
  })
}
