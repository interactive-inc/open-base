import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"

test("評価の一覧は、どの絞り方でも索引の順に読み、並べ直さない", async () => {
  const database = await createLocalD1Database()
  const issued: string[] = []
  const c = createContext({
    prepare: (query) => {
      issued.push(query)
      return database.prepare(query)
    },
    batch: database.batch.bind(database),
  })
  const sheets = new ReviewSheetRepository(c)
  const id = crypto.randomUUID()
  expect(await sheets.list(id, undefined, true)).toEqual([])
  expect(await sheets.list(id, id, true)).toEqual([])
  expect(await sheets.list(id, undefined, false)).toEqual([])
  expect(await sheets.list(id, id, false)).toEqual([])
  expect(await new ReviewCycleRepository(c).list()).toEqual([])

  const plans = []

  for (const query of issued) {
    const plan = await database
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    plans.push(plan.results.map((step) => step.detail))
  }

  expect(plans).toEqual([
    ["SCAN review_sheets USING INDEX review_sheets_updated"],
    ["SEARCH review_sheets USING INDEX review_sheets_cycle_updated (cycle_id=?)"],
    ["SEARCH review_sheets USING INDEX review_sheets_owner (owner_account_id=?)"],
    // 一つの期間に、本人のシートは一枚しかない。
    [
      expect.stringMatching(
        /^SEARCH review_sheets USING INDEX .*cycle_id=\? AND owner_account_id=\?/,
      ),
    ],
    ["SCAN review_cycles USING INDEX review_cycles_created"],
  ])
})
