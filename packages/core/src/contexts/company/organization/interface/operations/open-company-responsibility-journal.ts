import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyResponsibilityJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-responsibility-journal.adapter"

export type CompanyResponsibilityJournalPort = Readonly<{
  prepare: CompanyResponsibilityJournalAdapter["prepare"]
}>

export const OpenCompanyResponsibilityJournal: new (
  c: Context,
) => CompanyResponsibilityJournalPort = CompanyResponsibilityJournalAdapter
