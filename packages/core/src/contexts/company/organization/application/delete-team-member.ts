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

type Props = Readonly<{ actor: CompanyActorValue; unitId: string; accountId: string }>

/** チームから一員を外す。持ち主か、抜ける本人が行う。既に居なければ何もしない。 */
export class DeleteTeamMember {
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

    if (props.accountId !== props.actor.accountId && !before.isManagedBy(props.actor)) {
      return new CompanyForbiddenError("チームの一員は持ち主だけが決められます", "unit_not_owner")
    }

    const unit = before.withoutMember(props.accountId)

    if (unit instanceof CompanyOperationError) {
      return unit
    }

    return unit.equals(before) ? before : this.deps.units.save({ unit, before })
  }
}
