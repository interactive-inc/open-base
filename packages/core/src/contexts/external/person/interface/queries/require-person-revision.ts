import type { Context } from "@open-base/core/lib/database/execution-context"
import { personRevision } from "@open-base/core/external/person/interface/queries/utils"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/** 人物のある版が記録されていることを、参照を残す保存と同じバッチで確かめる文。 */
export class RequirePersonRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, revision: number) {
    return batchGuard(this.c.env.DB, sql`EXISTS ${personRevision(id, revision)}`)
  }
}
