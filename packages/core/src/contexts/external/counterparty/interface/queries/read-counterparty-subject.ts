import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  counterpartySubjectSchema,
  type CounterpartySubject,
} from "@open-base/core/external/counterparty/domain/customer-command"

/**
 * 取引先の主体（社外の組織か人物）を読む。主体は最初の版から変わらないので、最新の版で読んでも保存までに変わらない。
 * 取引先が記録されていなければ null。名称と役割は返さない。
 */
export async function readCounterpartySubject(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
): Promise<CounterpartySubject | null> {
  const [result] = await c.db.batch<{ subject: string | null }>([
    toD1Statement(
      c.db,
      sql`SELECT json_extract(snapshot_json, '$.subject') AS subject FROM ${counterparties}
        WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
    ),
    ...c.guards,
  ])
  const subject = result?.results[0]?.subject
  return subject ? counterpartySubjectSchema.parse(JSON.parse(subject)) : null
}
