import type { CompanyResourceWriteResult } from "@/contexts/company/ledger/interface/ports/company-resources"
import type { LedgerChangeValue } from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/ledger/domain/errors"
import { CompanyProfileChangeEntity } from "@/contexts/company/workforce/domain/entities/company-profile-change.entity"

type Context = Readonly<{
  append: (change: LedgerChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class CompanyProfileChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: CompanyProfileChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!CompanyProfileChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
