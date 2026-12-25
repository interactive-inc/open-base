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

type Props = Readonly<{ actor: CompanyActorValue; unitId: string; isPrivate: boolean }>

/** 集まりを非公開にするか、非公開を外す。チームは持ち主、部署は組織を管理する人が行う。 */
export class ChangeUnitPrivacy {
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

    if (!before.isManagedBy(props.actor)) {
      return new CompanyForbiddenError(
        "チームは持ち主、部署は組織を管理する人だけが非公開を変えられます",
        "unit_not_owner",
      )
    }

    const unit = before.withPrivacy(props.isPrivate)

    if (unit instanceof CompanyOperationError) {
      return unit
    }

    return unit.equals(before) ? before : this.deps.units.save({ unit, before })
  }
}
