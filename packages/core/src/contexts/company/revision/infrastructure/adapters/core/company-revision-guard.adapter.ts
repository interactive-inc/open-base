import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"

type RevisionTarget = Readonly<{
  organizationId: string
  expectedRevision: number
}>

/** SELECT が必ず一行を返し、組織不在も含む版不一致で batch を中断する。 */
export class CompanyRevisionGuardAdapter {
  constructor(private readonly c: Context) {}

  private valid(target: RevisionTarget) {
    return (
      ResourceRevisionValue.isIdentifier(target.organizationId) &&
      Number.isSafeInteger(target.expectedRevision) &&
      target.expectedRevision >= 0
    )
  }

  /** D1 と Drizzle の両方で、版の不一致・組織不在時は同じバッチの書き込みを取り消す。 */
  statement(target: RevisionTarget): D1PreparedStatement | Error {
    if (!this.valid(target)) {
      return new Error("Invalid Company organization revision guard")
    }

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
         SELECT 1 FROM company_organizations WHERE id = ${target.organizationId} AND revision = ${target.expectedRevision}
       ) THEN 1 ELSE json_extract('', '$') END AS revision_guard`,
    )
  }

  prepare(target: RevisionTarget): BatchItem<"sqlite"> | Error {
    if (!this.valid(target)) {
      return new Error("Invalid Company organization revision guard")
    }

    return this.c.var.database
      .select({
        revisionGuard: sql<number>`CASE WHEN
        (SELECT revision FROM company_organizations WHERE id = ${target.organizationId})
          = ${target.expectedRevision}
        THEN 0 ELSE json_extract('[]', 'company_revision_conflict') END`,
      })
      .from(sql`(SELECT 1) AS company_revision_guard`)
  }
}
