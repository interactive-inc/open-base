import { CompanyResourceJournalAdapter } from "@/contexts/company/revision/infrastructure/adapters/core/company-resource-journal.adapter"

export type CompanyResourceJournalPort = Pick<CompanyResourceJournalAdapter, "prepare">

export function openCompanyResourceJournal(
  ...args: ConstructorParameters<typeof CompanyResourceJournalAdapter>
): CompanyResourceJournalPort {
  const target = new CompanyResourceJournalAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
