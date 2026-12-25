import { localStatementSql } from "@tests/system/local-d1-fetch-client.test-support"
import { vi } from "vitest"

type Batch = (statements: D1PreparedStatement[]) => Promise<D1Result[]>

/** 次の保存のバッチに一度だけ割り込む。先に流れる読み取りだけのバッチには割り込まない。 */
export function interceptWriteBatch(
  database: D1Database,
  intercept: (statements: D1PreparedStatement[], batch: Batch) => Promise<D1Result[]>,
) {
  const batch = database.batch.bind(database) as Batch
  const spy = vi.spyOn(database, "batch")

  spy.mockImplementation(async (statements) => {
    if (
      !statements.some((statement) => /^\s*(insert|update)\b/i.test(localStatementSql(statement)))
    ) {
      return (await batch(statements)) as never
    }

    spy.mockImplementation(batch as never)
    return (await intercept(statements, batch)) as never
  })
  return spy
}
