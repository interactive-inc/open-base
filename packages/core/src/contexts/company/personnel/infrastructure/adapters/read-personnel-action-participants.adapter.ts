import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnexpectedError } from "@open-base/core/lib/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"

type Props = Readonly<{
  accountId: AccountIdValue["value"]
  requesterId: EmployeeId
  targetCode: string
}>

/** 人事変更の申請者、そのアカウント、対象の従業員を読む。対象がまだいなければ null を返す。 */
export class ReadPersonnelActionParticipantsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const directory = new CompanyEmployeeDirectory(this.c)

    const found = await Promise.all([
      directory.findByCode(props.targetCode),
      directory.findById(props.requesterId),
      new RequireActiveAccount(this.c).execute({ accountId: props.accountId }),
    ])

    const target = found[0]
    const requester = found[1]
    const accountId = found[2]

    if (target instanceof Error || requester instanceof Error) {
      return new UnexpectedError("人事変更申請の参加者を取得できません", {
        cause: target instanceof Error ? target : requester,
      })
    }

    if (requester === null || requester.employeeCode === null) {
      return new UnexpectedError("申請者のCompany従業員が見つかりません")
    }

    if (accountId instanceof Error) {
      return new UnexpectedError("申請者のSystemアカウントを解決できません", { cause: accountId })
    }

    return {
      target,
      requester: { ...requester, employeeCode: requester.employeeCode },
      accountId,
    }
  }
}
