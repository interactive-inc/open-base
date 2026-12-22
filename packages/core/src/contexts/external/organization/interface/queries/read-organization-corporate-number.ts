import type { Context } from "@open-base/core/lib/database/execution-context"
import { latestCorporateNumber } from "@open-base/core/external/organization/interface/queries/utils"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 組織の最新の版の法人番号を読む。組織が記録されていなければ null、法人番号の無い組織は `corporate_number` が null。
 * 法人番号の一致を根拠にする業務が使い、読んだ値は `requireOrganizationCorporateNumber` で保存と同じバッチで確かめる。
 */
export class ReadOrganizationCorporateNumber {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(id: string) {
    const result = (
      await this.c.env.DB.batch<{ corporate_number: string | null }>([
        toD1Statement(this.c.env.DB, latestCorporateNumber(id)),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { corporate_number: row.corporate_number ?? null } : null
  }
}

/** 組織が記録されていて、最新の版の法人番号が読んだ値のままであることを、保存と同じバッチで確かめる。 */
export class RequireOrganizationCorporateNumber {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, corporateNumber: string | null) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM (${latestCorporateNumber(id)}) current WHERE current.corporate_number IS ${corporateNumber})`,
    )
  }
}
