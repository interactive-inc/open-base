import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ObjectiveReference } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { referencedObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/referenced-objective-sql"

type Props = Readonly<{
  reference: ObjectiveReference
  viewer: ObjectiveViewer
}>

/**
 * 他の業務が上位の目標を参照するときに、保存と同じバッチで目標を検査する。指定の版があり、最新の版が有効で、
 * 参照する人がその目標の閲覧の範囲に入らなければ全体を取り消す。閲覧できない目標は、無い目標と区別しない。
 */
export class RequireVisibleObjective {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(this.c.env.DB, referencedObjectiveSql(props.reference, props.viewer))
  }
}
