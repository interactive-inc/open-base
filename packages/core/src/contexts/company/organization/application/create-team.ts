import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { UnitEntity } from "@open-base/core/company/organization/domain/entities/unit.entity"
import type { UnitRepository } from "@open-base/core/company/organization/infrastructure/repositories/unit.repository"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{ units: UnitRepository }>

type Props = Readonly<{
  actor: CompanyActorValue
  idempotencyKey: string
  name: string
  purpose: string
  /** null は、会社の全体の下に置く。 */
  parentId: string | null
  isPrivate: boolean
  /** 一員と組織を管理する人のほかには、チームがあることも見せない。 */
  isUndisclosed: boolean
  isCharted: boolean
}>

/** チームを作り、作った人を持ち主にする。同じ人が同じ鍵で送り直したときは、作ったチームを返す。 */
export class CreateTeam {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<Readonly<{ team: UnitEntity; isCreated: boolean }> | CompanyOperationError> {
    if (!props.actor.canUseUnits()) {
      return new CompanyForbiddenError()
    }

    const team = UnitEntity.createTeam({
      id: CompanyIdValue.derive("team", props.actor.accountId, props.idempotencyKey),
      name: props.name,
      purpose: props.purpose,
      parentId: props.parentId,
      isPrivate: props.isPrivate,
      isUndisclosed: props.isUndisclosed,
      isCharted: props.isCharted,
      ownerAccountId: props.actor.accountId,
    })

    const created = await this.deps.units.find(team.id)

    if (created instanceof CompanyOperationError) {
      return created
    }

    if (created !== null) {
      return created.version > 1 || created.equals(team)
        ? { team: created, isCreated: false }
        : new CompanyConflictError("同じ鍵で別のチームを作っています", "idempotency_conflict")
    }

    if (props.parentId !== null) {
      const parent = await this.deps.units.find(props.parentId)

      if (parent instanceof CompanyOperationError) {
        return parent
      }

      if (parent === null || !parent.isVisibleTo(props.actor)) {
        return new CompanyNotFoundError("上の集まりがありません", "unit_parent_not_found")
      }

      const accepted = parent.accepts(team, props.actor)

      if (accepted instanceof CompanyOperationError) {
        return accepted
      }
    }

    const saved = await this.deps.units.save({ unit: team, before: null })

    return saved instanceof CompanyOperationError ? saved : { team: saved, isCreated: true }
  }
}
