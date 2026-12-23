import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  organizationHeads as heads,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 組織の最新の版の法人番号を読む。組織が記録されていなければ null、法人番号の無い組織は `corporate_number` が null。
 * 法人番号の一致を根拠にする業務が使う。
 */
export class ReadOrganizationCorporateNumber {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch<{ corporate_number: string | null }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT json_extract(${organizations.snapshotJson}, '$.corporate_number') AS corporate_number
    FROM ${organizations} JOIN ${heads}
      ON ${heads.recordId} = ${organizations.recordId} AND ${heads.revision} = ${organizations.revision}
    WHERE ${heads.recordId} = ${props.id}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { corporate_number: row.corporate_number ?? null } : null
  }
}
