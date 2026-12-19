import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { AccountLinkChangeEntity } from "@open-base/core/company/profile/domain/entities/account-link-change.entity"

type Context = Readonly<{
  append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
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
