import type { CompanyLedgerStorage } from "@/contexts/company/organization/interface/operations/open-company-ledger"

export type CompanyResourceWriteGuard = NonNullable<CompanyLedgerStorage["writeGuard"]>
