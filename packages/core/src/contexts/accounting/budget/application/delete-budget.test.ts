import { expect, test } from "vitest"
import { deleteBudget } from "@open-base/core/accounting/budget/application/delete-budget"

type Latest = Readonly<{ revision: number; status: string; confirmation: unknown }>

/** 最新の版だけを返し、消す文を流したかを数える予算の台帳。 */
function budgets(latest: Latest | null, outcome: unknown = { id: "x", deleted_revisions: 1 }) {
  const calls: unknown[] = []
  return {
    calls,
    budgets: {
      find: async () =>
        latest && {
          latest: {
            revision: latest.revision,
            snapshot: { status: latest.status, confirmation: latest.confirmation },
          },
        },
      delete: async (command: unknown) => {
        calls.push(command)
        return outcome
      },
    } as never,
  }
}

const id = crypto.randomUUID()

test("一度も確定していない予算は読んだ版で消し、確定した予算は補正の下書きでも消さない", async () => {
  const draft = budgets({ revision: 2, status: "draft", confirmation: null })
  expect(await deleteBudget(draft, { id, expected_revision: 1 })).toBe("budget_revision_conflict")
  expect(draft.calls).toEqual([])
  expect(await deleteBudget(draft, { id, expected_revision: 2 })).toEqual({
    id: "x",
    deleted_revisions: 1,
  })
  const cancelled = budgets({ revision: 2, status: "cancelled", confirmation: null })
  expect(await deleteBudget(cancelled, { id, expected_revision: 2 })).toMatchObject({ id: "x" })
  const amended = budgets({ revision: 4, status: "draft", confirmation: { revision: 3 } })
  expect(await deleteBudget(amended, { id, expected_revision: 4 })).toBe(
    "budget_confirmed_retained",
  )
  expect(amended.calls).toEqual([])
  expect(await deleteBudget(budgets(null), { id, expected_revision: 1 })).toBe("budget_unavailable")
})

test("消す文が断った理由を予算の言葉に直す", async () => {
  const draft = { revision: 1, status: "draft", confirmation: null }
  const run = (outcome: string) =>
    deleteBudget(budgets(draft, outcome), { id, expected_revision: 1 })
  expect(await run("catalog_record_unavailable")).toBe("budget_unavailable")
  expect(await run("catalog_record_referenced")).toBe("budget_confirmed_retained")
  expect(await run("catalog_revision_conflict")).toBe("budget_revision_conflict")
})
