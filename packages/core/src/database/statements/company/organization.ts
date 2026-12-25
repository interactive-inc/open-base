import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const organizationChanges = Object.freeze({
  /** 組織の版を一つ進める。部署、所属、上長、責任のどれかを変えるバッチに一度だけ入れる。 */
  advanceRevision(input: Readonly<{ updatedAt: number }>): SQL {
    return sql`UPDATE company_organization_lifecycle_states
      SET revision = revision + 1, updated_at = max(updated_at, ${input.updatedAt}) WHERE id = 1`
  },
})
