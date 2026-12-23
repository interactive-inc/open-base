import type { Context } from "@open-base/core/lib/database/execution-context"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  contactId: string
  personId: string
}>

/**
 * 連絡先が人物の持つ連絡先かを読む。持ち主は最初の版から変わらないので、最初の版を読む。手段と宛先は返さない。
 */
export class IsPersonContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ one: sql<number>`1` })
            .from(contacts)
            .where(
              and(
                eq(contacts.recordId, props.contactId),
                eq(contacts.revision, 1),
                sql`json_extract(${contacts.snapshotJson}, '$.owner.type') = 'person'`,
                sql`json_extract(${contacts.snapshotJson}, '$.owner.person_id') = ${props.personId}`,
              ),
            )
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }
}
