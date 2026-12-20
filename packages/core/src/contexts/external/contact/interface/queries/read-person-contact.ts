import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 連絡先が記録されていて、持ち主が指定の人物か。持ち主は最初の版から変わらないので、最初の版を読む。 */
function ofPerson(contactId: string, personId: string) {
  return and(
    eq(contacts.recordId, contactId),
    eq(contacts.revision, 1),
    sql`json_extract(${contacts.snapshotJson}, '$.owner.type') = 'person'`,
    sql`json_extract(${contacts.snapshotJson}, '$.owner.person_id') = ${personId}`,
  )
}

/**
 * 連絡先が人物の持つ連絡先かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requirePersonContact` が
 * 保存と同じバッチで守る。手段と宛先は返さない。
 */
export async function isPersonContact(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  contactId: string,
  personId: string,
) {
  const [result] = await c.db.batch([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(contacts)
        .where(ofPerson(contactId, personId))
        .limit(1),
    ),
    ...c.guards,
  ])
  return (result?.results.length ?? 0) > 0
}

/** 他の業務が人物の連絡先を指すときに、保存と同じバッチで、連絡先がその人物の持つものであることを確かめる。 */
export function requirePersonContact(db: D1Database, contactId: string, personId: string) {
  return toD1Statement(
    db,
    sql`SELECT CASE WHEN EXISTS ${new QueryBuilder()
      .select({ one: sql`1` })
      .from(contacts)
      .where(ofPerson(contactId, personId))} THEN 1 ELSE json_extract('', '$') END AS ok`,
  )
}
