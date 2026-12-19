import type { CompanyResourceWriteResult } from "@/contexts/company/ledger/interface/ports/company-resources"
import type { LedgerChangeValue } from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/ledger/domain/errors"
import { OrganizationChangeEntity } from "@/contexts/company/organization/domain/entities/organization-change.entity"

type Context = Readonly<{
  append: (change: LedgerChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class OrganizationChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: OrganizationChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!OrganizationChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
