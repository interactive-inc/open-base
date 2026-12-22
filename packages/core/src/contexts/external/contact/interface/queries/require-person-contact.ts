import type { Context } from "@open-base/core/lib/database/execution-context"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { personOwnership } from "@open-base/core/external/contact/interface/queries/utils"
import { sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  contactId: string
  personId: string
}>

/** 他の業務が人物の連絡先を指すときに、保存と同じバッチで、連絡先がその人物の持つものであることを確かめる。 */
export class RequirePersonContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(contacts)
        .where(
          personOwnership(props.contactId, props.personId),
        )} THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}
