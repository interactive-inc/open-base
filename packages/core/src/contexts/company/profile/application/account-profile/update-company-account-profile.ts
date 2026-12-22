import type { CompanyAccountProfileRepository } from "@open-base/core/company/profile/infrastructure/repositories/account-profile/company-account-profile.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyAccountProfileEntity } from "@open-base/core/company/profile/domain/entities/company-account-profile.entity"

type Deps = Readonly<{ companyAccountProfileRepository: CompanyAccountProfileRepository }>

type Props = Readonly<{ organizationId: string; accountId: string; displayName: string; now: Date }>

/** 会社アカウントのプロフィールを更新する。 */
export class UpdateCompanyAccountProfile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const current: CompanyAccountProfileEntity | null | Error =
      await this.deps.companyAccountProfileRepository.find({
        organizationId: props.organizationId,
        accountId: props.accountId,
      })

    if (current instanceof Error || current === null) {
      return current
    }

    const updated = current.rename(props.displayName, props.now)

    if (updated instanceof Error) {
      return updated
    }

    if (updated.displayName === current.displayName) {
      return current
    }

    const saved = await this.deps.companyAccountProfileRepository.save(updated)

    return saved instanceof Error ? saved : updated
  }
}
