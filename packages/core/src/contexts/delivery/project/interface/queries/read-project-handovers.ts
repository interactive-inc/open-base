import type { Context } from "@open-base/core/lib/database/execution-context"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  owner_employee_id: string
  isOwnerRetired: boolean
  after?: string | undefined
}>

/** 引き継ぎに必要な識別子と版だけを返す。案件の内容と担当者は管理者にも開示しない。 */
export class ReadProjectHandovers {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!props.isOwnerRetired) {
      return new ForbiddenError("project_handover_forbidden")
    }

    const access = this.c.var.revisions.access

    const batch = await this.c.env.DB.batch<{ id: string; revision: number }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT limited.record_id AS id, limited.revision FROM ${projectRevisions} limited
        WHERE limited.owner_employee_id = ${props.owner_employee_id} AND limited.record_id > ${props.after ?? ""}
          AND json_extract(limited.snapshot_json, '$.member_employee_ids') IS NOT NULL
          AND limited.revision = (SELECT max(head.revision) FROM ${projectRevisions} head
            WHERE head.record_id = limited.record_id)
        ORDER BY limited.record_id LIMIT 101`,
      ),
      ...access.guards,
    ])

    const rows = batch[0]?.results ?? []
    const data = rows.slice(0, 100)

    await access.disclose("project_handover", data)

    return { data, next: rows.length > 100 ? data.at(-1)?.id : null }
  }
}
