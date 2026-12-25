import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  id: string
  code: string
  name: string
  kind: string
  parentId: string | null
  membership: "appointed" | "chosen"
  isPrivate: boolean
  isUndisclosed: boolean
  isCharted: boolean
  purpose: string
  archivedAt: string | null
  version: number
}>

/** 部署の表に、台帳に無い値を書く文を返す。部署は非公開の印と版だけ、チームは行の全てを書く。 */
export class PrepareUnitRow {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      props.membership === "appointed"
        ? sql`UPDATE company_units SET is_private = ${Number(props.isPrivate)}, version = ${props.version}
          WHERE id = ${props.id}`
        : sql`INSERT INTO company_units (id, code, name, kind, parent_id, membership, is_private, is_undisclosed,
            is_charted, purpose, archived_at, version)
          VALUES (${props.id}, ${props.code}, ${props.name}, ${props.kind}, ${props.parentId}, ${props.membership},
            ${Number(props.isPrivate)}, ${Number(props.isUndisclosed)}, ${Number(props.isCharted)}, ${props.purpose},
            ${props.archivedAt}, ${props.version})
          ON CONFLICT (id) DO UPDATE SET name = excluded.name, parent_id = excluded.parent_id,
            is_private = excluded.is_private, is_charted = excluded.is_charted, purpose = excluded.purpose,
            archived_at = excluded.archived_at, version = excluded.version`,
    )
  }
}
