import { expect, test } from "vitest"
import { deleteOpportunity } from "@open-base/core/commerce/opportunity/application/delete-opportunity"

const id = crypto.randomUUID()
const command = { id, expected_revision: 3 }
const unreferenced = {} as D1PreparedStatement
const preparation = { unreferenced: () => [unreferenced] }

type Result =
  | { id: string; deleted_revisions: number }
  | "catalog_record_unavailable"
  | "catalog_revision_conflict"
  | "catalog_record_referenced"
  | "reference_unavailable"

function fake(result: Result = { id, deleted_revisions: 3 }) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      delete: async (command: unknown, references: readonly D1PreparedStatement[]) => {
        calls.push({ command, references })
        return result
      },
    },
  }
}

test("失注の商談も、活動・見積・受注・見込みの写しの参照を同じバッチで確かめて消す", async () => {
  const { repository, calls } = fake()
  expect(await deleteOpportunity(repository, command, preparation)).toEqual({
    id,
    deleted_revisions: 3,
  })
  expect(calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い商談、古い版、参照が残る商談を符号で分ける", async () => {
  const run = (result: Result) => deleteOpportunity(fake(result).repository, command, preparation)
  expect(await run("catalog_record_unavailable")).toBe("opportunity_not_found")
  expect(await run("catalog_revision_conflict")).toBe("opportunity_revision_conflict")
  expect(await run("reference_unavailable")).toBe("opportunity_referenced")
})
