import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

type Props = Readonly<{
  reference: Readonly<{ id: string; revision: number }>
  viewer: ObjectiveViewer
}>

/** 指定の版があり、最新の版が有効で、参照する人がその目標の閲覧の範囲に入るか。閲覧できない目標は、無い目標と区別しない。 */
export class IsObjectiveVisible {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return new ObjectiveRepository(this.c).isReferable(props.reference, props.viewer)
  }
}
