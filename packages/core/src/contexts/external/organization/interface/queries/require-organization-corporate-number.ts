import type { Context } from "@open-base/core/lib/database/execution-context"
import { latestCorporateNumber } from "@open-base/core/external/organization/interface/queries/utils"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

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
