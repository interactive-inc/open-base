import { sql, type SQL } from "drizzle-orm"
import {
  leadHeads as heads,
  leadRevisions as leads,
} from "@open-base/core/database/schema/marketing/lead"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

/**
 * 最新の版が進行中のリードが指す社外の組織の識別子を、`id` の列で選ぶ副問い合わせ。対象外のリードと、取引を始めたリードは
 * 進行中に数えない。組織の一覧の条件に入れて、進行中のリードが無い組織を探すために使う。
 */
export class OpenLeadOrganizationIdsSql {
  execute(): SQL {
    return sql`SELECT json_extract(${leads.snapshotJson}, '$.organization_id') AS id FROM ${leads}
      WHERE json_extract(${leads.snapshotJson}, '$.status') IN ('new', 'working', 'nurturing')
        AND ${isLatestCatalogRevision({ table: leads, head: heads }, leads)}`
  }
}
