import { openLedgerEntries } from "@/contexts/company/ledger/interface/operations/open-ledger-entries"
import { OrganizationLedgerProjectionAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/organization-ledger-projection.adapter"

export type CompanyLedgerStorage = Omit<
  Parameters<typeof openLedgerEntries>[0],
  "prepareProjection"
>

export function openCompanyLedger(context: CompanyLedgerStorage) {
  const projection = new OrganizationLedgerProjectionAdapter(context)
  return openLedgerEntries({ ...context, prepareProjection: projection.prepare.bind(projection) })
}
