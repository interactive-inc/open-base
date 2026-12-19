import type { CompanyAccountProfileEntity } from "@open-base/core/company/profile/domain/entities/company-account-profile.entity"
import type { CompanyAccountProfilePort } from "@open-base/core/company/profile/infrastructure/repositories/account-profile/company-account-profile.repository"

type UpdateCompanyAccountProfileContext = CompanyAccountProfilePort
type Context = UpdateCompanyAccountProfileContext

/** 会社アカウントのプロフィールを更新する。 */
export class UpdateCompanyAccountProfile {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(organizationId: string, accountId: string, displayName: string, now: Date) {
    const current: CompanyAccountProfileEntity | null | Error = await this.c.find({
      organizationId,
      accountId,
    })
    if (current instanceof Error || current === null) return current

    const updated = current.rename(displayName, now)
    if (updated instanceof Error) return updated
    if (updated.displayName === current.displayName) return current

    const saved = await this.c.save(updated)
    return saved instanceof Error ? saved : updated
  }
}
