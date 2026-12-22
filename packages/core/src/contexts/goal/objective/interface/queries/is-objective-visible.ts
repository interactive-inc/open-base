import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ObjectiveReference } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { referencedObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/referenced-objective-sql"

type Props = Readonly<{
  reference: ObjectiveReference
  viewer: ObjectiveViewer
}>

/** 指定の版があり、最新の版が有効で、参照する人がその目標の閲覧の範囲に入るか。閲覧できない目標は、無い目標と区別しない。 */
export class IsObjectiveVisible {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(this.c.env.DB, referencedObjectiveSql(props.reference, props.viewer))
  }
}
