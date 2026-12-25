import {
  CompanyConflictError,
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
  expectedVersion: number
  name: string
  purpose: string
  /** null は、会社の全体の下に置く。 */
  parentId: string | null
  isCharted: boolean
  isArchived: boolean
}>

/** チームの名前、目的、上の集まり、組織図に出すかを書き換え、閉じるか開き直す。 */
export class UpdateTeam {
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
      return new CompanyForbiddenError("チームの設定は持ち主だけが変えられます", "unit_not_owner")
    }

    const parentId = await this.resolveParent(before, props)

    if (parentId instanceof CompanyOperationError) {
      return parentId
    }

    const unit = before.withSettings({
      name: props.name,
      purpose: props.purpose,
      parentId,
      isCharted: props.isCharted,
      archivedAt: props.isArchived ? (before.archivedAt ?? this.c.var.now().toISOString()) : null,
    })

    if (unit instanceof CompanyOperationError) {
      return unit
    }

    if (unit.equals(before)) {
      return before
    }

    if (before.version !== props.expectedVersion) {
      return new CompanyConflictError("集まりが更新されています", "unit_changed")
    }

    return this.deps.units.save({ unit, before })
  }

  /** 上に置く集まりを決める。上を変えるときは、変える人がその下に置けて、輪にならないことを確かめる。 */
  private async resolveParent(
    before: UnitEntity,
    props: Props,
  ): Promise<string | null | CompanyOperationError> {
    const parentId = props.parentId ?? before.parentId

    if (parentId === null || props.parentId === before.parentId) {
      return props.parentId
    }

    const parent = await this.deps.units.find(parentId)

    if (parent instanceof CompanyOperationError) {
      return parent
    }

    const isVisible = parent?.isVisibleTo(props.actor) === true

    // 見えない上の集まりは null で見せているので、null を送り返されても外さない。
    if (props.parentId === null) {
      return isVisible ? null : before.parentId
    }

    if (parent === null || !isVisible) {
      return new CompanyNotFoundError("上の集まりがありません", "unit_parent_not_found")
    }

    const isWithin = await this.deps.units.isWithin({ unitId: parent.id, ancestorId: before.id })

    if (isWithin instanceof CompanyOperationError) {
      return isWithin
    }

    if (isWithin) {
      return new CompanyConflictError("自分の下の集まりは上に置けません", "hierarchy_cycle")
    }

    const accepted = parent.accepts(before, props.actor)

    return accepted instanceof CompanyOperationError ? accepted : parent.id
  }
}
