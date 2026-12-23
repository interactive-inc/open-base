import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const journalChanges = Object.freeze({
  advanceImportRevision(
    input: Readonly<{ organizationId: string; updatedAt: number; expectedRevision: number }>,
  ): SQL {
    return sql`UPDATE company_organizations SET revision = revision + 1, updated_at = ${input.updatedAt} WHERE id = ${input.organizationId} AND revision = ${input.expectedRevision}`
  },
})
