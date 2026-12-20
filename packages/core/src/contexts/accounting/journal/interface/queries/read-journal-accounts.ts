import { sql } from "drizzle-orm"
import { journalAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/journal/journals"
import {
  journalAccountCommandSchema,
  normalSideOf,
} from "@open-base/core/accounting/journal/domain/account-command"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 他のcontextが指す勘定科目の最新の版。補助科目と有効期間は返さない。 */
export type JournalAccountHead = Readonly<{
  id: string
  revision: number
  code: string
  name: string
  normal_side: "debit" | "credit"
  status: "active" | "voided"
}>

/** 科目の最新の版を読む文。識別子の一覧は一つのJSONの値で束縛する。 */
export function latestJournalAccountsStatement(db: D1Database, ids: readonly string[]) {
  return toD1Statement(
    db,
    sql`SELECT a.record_id AS id, a.revision AS revision, a.snapshot_json AS snapshot_json
      FROM ${accounts} a
      WHERE a.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
        AND a.revision = (SELECT max(head.revision) FROM ${accounts} head WHERE head.record_id = a.record_id)
      ORDER BY a.record_id`,
  )
}

export function toJournalAccountHead(row: {
  id: string
  revision: number
  snapshot_json: string
}): JournalAccountHead {
  const snapshot = journalAccountCommandSchema.parse(JSON.parse(row.snapshot_json))
  return {
    id: row.id,
    revision: row.revision,
    code: snapshot.code,
    name: snapshot.name,
    normal_side: normalSideOf(snapshot.category),
    status: snapshot.status,
  }
}

/**
 * 指定の勘定科目の最新の版を返す。無い科目は返さない。返す文は、読んだ科目に版が足されたら同じバッチ全体を取り消す
 * ので、他のcontextが科目を指す記録の保存に並べると、保存の時まで科目が取り消されていないことを確かめられる。
 */
export async function readJournalAccounts(db: D1Database, accountIds: readonly string[]) {
  const ids = [...new Set(accountIds)]
  const [result] = await db.batch<{ id: string; revision: number; snapshot_json: string }>([
    latestJournalAccountsStatement(db, ids),
  ])
  const found = (result?.results ?? []).map(toJournalAccountHead)
  const expected = JSON.stringify(found.map((account) => [account.id, account.revision]))
  return {
    accounts: found,
    guard: batchGuard(
      db,
      sql`NOT EXISTS (
        SELECT 1 FROM json_each(${expected}) item
        WHERE (SELECT max(head.revision) FROM ${accounts} head
          WHERE head.record_id = json_extract(item.value, '$[0]')) IS NOT json_extract(item.value, '$[1]')
      )`,
    ),
  }
}
