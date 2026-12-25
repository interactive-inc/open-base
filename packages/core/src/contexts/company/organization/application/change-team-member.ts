import {
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { UnitEntity } from "@open-base/core/company/organization/domain/entities/unit.entity"
import type { UnitRepository } from "@open-base/core/company/organization/infrastructure/repositories/unit.repository"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{ units: UnitRepository }>

type Props = Readonly<{
  actor: CompanyActorValue
  unitId: string
  accountId: string
  /** 足す相手が、今サインインできる人か。 */
  isActiveAccount: boolean
  role: "owner" | "member"
  recordsByDefault: boolean
}>

/**
 * チームに一員を足すか、役と記録の既定の置き場を書き換える。持ち主が行う。
 * 自分の既定の置き場だけは、持ち主でない一員も選べる。
 */
export class ChangeTeamMember {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<UnitEntity | CompanyOperationError> {
    if (!props.actor.canUseUnits()) {
      return new CompanyForbiddenError()
    }

    const before = await this.deps.units.find(props.unitId)

    if (before instanceof CompanyOperationError) {
      return before
    }

    if (before === null || !before.isVisibleTo(props.actor)) {
      return new CompanyNotFoundError("集まりがありません", "unit_not_found")
    }

    const member = before.findMember(props.accountId)
    const isOwnChoice = props.accountId === props.actor.accountId && member?.role === props.role

    if (!isOwnChoice && !before.isManagedBy(props.actor)) {
      return new CompanyForbiddenError("チームの一員は持ち主だけが決められます", "unit_not_owner")
    }

    if (member === null && !props.isActiveAccount) {
      return new CompanyNotFoundError("足す相手のアカウントがありません", "unit_account_not_found")
    }

    const unit = before.withMember({
      accountId: props.accountId,
      role: props.role,
      recordsByDefault: props.recordsByDefault,
    })

    if (unit instanceof CompanyOperationError) {
      return unit
    }

    return unit.equals(before) ? before : this.deps.units.save({ unit, before })
  }
}
