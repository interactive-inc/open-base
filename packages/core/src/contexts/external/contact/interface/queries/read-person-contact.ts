import type { Context } from "@open-base/core/lib/database/execution-context"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { personOwnership } from "@open-base/core/external/contact/interface/queries/utils"
import { sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 連絡先が人物の持つ連絡先かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requirePersonContact` が
 * 保存と同じバッチで守る。手段と宛先は返さない。
 */
export class IsPersonContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(contactId: string, personId: string) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ one: sql<number>`1` })
            .from(contacts)
            .where(personOwnership(contactId, personId))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results.length ?? 0) > 0
  }
}

/** 他の業務が人物の連絡先を指すときに、保存と同じバッチで、連絡先がその人物の持つものであることを確かめる。 */
export class RequirePersonContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(contactId: string, personId: string) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(contacts)
        .where(personOwnership(contactId, personId))} THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}
