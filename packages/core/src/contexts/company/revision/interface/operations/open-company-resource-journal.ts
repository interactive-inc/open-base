import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyResourceJournalAdapter } from "@open-base/core/company/revision/infrastructure/adapters/core/company-resource-journal.adapter"

export type CompanyResourceJournalPort = Readonly<{
  prepare: CompanyResourceJournalAdapter["prepare"]
}>

export const OpenCompanyResourceJournal: new (c: Context) => CompanyResourceJournalPort =
  CompanyResourceJournalAdapter
