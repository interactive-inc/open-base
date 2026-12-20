import { sql } from "drizzle-orm"
import {
  organizationHeads as heads,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization/organizations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 組織の最新の版の法人番号を `corporate_number` として読む問い合わせ。 */
const latest = (id: string) =>
  sql`SELECT json_extract(${organizations.snapshotJson}, '$.corporate_number') AS corporate_number
    FROM ${organizations} JOIN ${heads}
      ON ${heads.recordId} = ${organizations.recordId} AND ${heads.revision} = ${organizations.revision}
    WHERE ${heads.recordId} = ${id}`

/**
 * 組織の最新の版の法人番号を読む。組織が記録されていなければ null、法人番号の無い組織は `corporate_number` が null。
 * 法人番号の一致を根拠にする業務が使い、読んだ値は `requireOrganizationCorporateNumber` で保存と同じバッチで確かめる。
 */
export async function readOrganizationCorporateNumber(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
) {
  const [result] = await c.db.batch<{ corporate_number: string | null }>([
    toD1Statement(c.db, latest(id)),
    ...c.guards,
  ])
  const row = result?.results[0]
  return row ? { corporate_number: row.corporate_number ?? null } : null
}

/** 組織が記録されていて、最新の版の法人番号が読んだ値のままであることを、保存と同じバッチで確かめる。 */
export function requireOrganizationCorporateNumber(
  db: D1Database,
  id: string,
  corporateNumber: string | null,
) {
  return batchGuard(
    db,
    sql`EXISTS (SELECT 1 FROM (${latest(id)}) current WHERE current.corporate_number IS ${corporateNumber})`,
  )
}
