import type { Context } from "@open-base/core/lib/database/execution-context"
import { personRevision } from "@open-base/core/external/person/interface/queries/utils"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 人物のある版が記録されているかを読む。他の業務が、人物の操作で訂正した版を参照として残す前に使う。氏名は返さない。
 */
export class HasPersonRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(id: string, revision: number) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(this.c.env.DB, personRevision(id, revision).limit(1)),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results.length ?? 0) > 0
  }
}

/** 人物のある版が記録されていることを、参照を残す保存と同じバッチで確かめる文。 */
export class RequirePersonRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, revision: number) {
    return batchGuard(this.c.env.DB, sql`EXISTS ${personRevision(id, revision)}`)
  }
}
