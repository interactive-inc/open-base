import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  organizationId: string
  id: string
  revision: number
}>

/**
 * `readDepartmentPeriods` で読んだ部署の版が、保存の時にも最新であることを確かめる文。読んでから保存するまでに部署の
 * 期間が変わっていれば、同じバッチ全体を取り消す。
 */
export class RequireDepartmentRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT revision = ${props.revision} AND json_extract(snapshot_json, '$.organization_id') = ${props.organizationId}
      FROM ${departments} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1) IS 1`,
    )
  }
}
