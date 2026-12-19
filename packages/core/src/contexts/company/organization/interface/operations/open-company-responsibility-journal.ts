import { CompanyResponsibilityJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-responsibility-journal.adapter"

export type CompanyResponsibilityJournalPort = Pick<CompanyResponsibilityJournalAdapter, "prepare">

export function openCompanyResponsibilityJournal(
  ...args: ConstructorParameters<typeof CompanyResponsibilityJournalAdapter>
): CompanyResponsibilityJournalPort {
  const target = new CompanyResponsibilityJournalAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
