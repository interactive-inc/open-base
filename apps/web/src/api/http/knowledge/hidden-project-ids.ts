import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"

/** 案件の公開照会から、ファイルの付け先で隠す案件を選ぶ。案件の限定の決まりは、案件の側だけが持つ。 */
export const hiddenProjectIds: HiddenProjectIds = (employeeId) =>
  new HiddenProjectIdsSql().execute({ employeeId })
