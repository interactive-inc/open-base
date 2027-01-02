import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ id: z.string(), revision: z.number(), name: z.string() })

type Props = Readonly<{ id?: string | undefined; offset: number; limit: number }>

/** 商品・サービスの最新の版の名前を、識別子の順に返す。取扱を終えたものも返す。 */
export class ReadOfferingNames {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id, current.revision,
          json_extract(current.snapshot_json, '$.name') AS name
        FROM ${offerings} current
        WHERE current.revision = (SELECT max(revision) FROM ${offerings} WHERE record_id = current.record_id)
          ${props.id === undefined ? sql`` : sql`AND current.record_id = ${props.id}`}
        ORDER BY current.record_id LIMIT ${props.limit} OFFSET ${props.offset}`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
