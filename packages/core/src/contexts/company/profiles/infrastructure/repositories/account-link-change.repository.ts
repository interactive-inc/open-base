import type { CompanyResourceWriteResult } from "@/contexts/company/ledger/interface/ports/company-resources"
import type { LedgerChangeValue } from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/ledger/domain/errors"
import { AccountLinkChangeEntity } from "@/contexts/company/profiles/domain/entities/account-link-change.entity"

type Context = Readonly<{
  append: (change: LedgerChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class AccountLinkChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: AccountLinkChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!AccountLinkChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
