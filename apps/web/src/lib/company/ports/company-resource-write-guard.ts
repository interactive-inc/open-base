import type { CompanyRevisionStorage } from "@/contexts/company/organization/interface/operations/open-company-revisions"

export type CompanyResourceWriteGuard = NonNullable<CompanyRevisionStorage["writeGuard"]>
