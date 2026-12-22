import type { Context } from "@open-base/core/lib/database/execution-context"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { openProjectSql } from "@open-base/core/work/project/infrastructure/repositories/lib/open-project-sql"

type Props = Readonly<{
  projectId: string
}>

/**
 * 他の業務が案件に記録を足すときに、保存と同じバッチで案件を検査する。案件の最新の版が予定か進行中でなければ全体を
 * 取り消す。読んだ後に案件が完了や取消になっても、締めた案件には書き込ませない。
 */
export class RequireOpenProject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(this.c.env.DB, openProjectSql(props.projectId))
  }
}
