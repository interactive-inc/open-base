import { LedgerEntryRepository } from "@/contexts/company/ledger/infrastructure/repositories/ledger-entry.repository"
import { LedgerEntryEntity } from "@/contexts/company/ledger/domain/entities/ledger-entry.entity"
import type { LedgerChangeValue } from "@/contexts/company/ledger/domain/values/ledger-change.value"
import type { CompanyResourceWriteResult } from "@/contexts/company/ledger/interface/ports/company-resources"

export function openLedgerEntries(context: ConstructorParameters<typeof LedgerEntryRepository>[0]) {
  const repository = new LedgerEntryRepository(context)
  return async (change: LedgerChangeValue): Promise<CompanyResourceWriteResult> => {
    const entry = LedgerEntryEntity.create(change)
    if (entry instanceof Error) return { kind: "invalid", error: entry }
    return repository.save(entry)
  }
}
