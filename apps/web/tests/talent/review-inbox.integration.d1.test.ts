import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { UnexpectedError } from "@open-base/core/lib/errors"
import { expect, test, vi } from "vitest"
import { reviewHttpFixture } from "@tests/talent/review-http.test-support"

type Page = { data: { id: string }[]; next_offset: number | null }

/** 期間を `count` 件作り、それぞれで本人が目標を提出する。評価者は二人とも、全員の承認を待つ段階の候補になる。 */
async function submittedFixture(count: number) {
  const fixture = await reviewHttpFixture()
  const sheets: { id: string; cycleId: string }[] = []
  for (let index = 0; index < count; index++) {
    const cycle = await fixture.createCycle({ id: crypto.randomUUID() })
    const sheet = await fixture.createSheet(0, {
      id: crypto.randomUUID(),
      cycle_id: cycle.id,
      goals: [fixture.goal],
    })
    await fixture.change(
      0,
      { operation: "submit_goals", expected_revision: 1, reason: "提出" },
      crypto.randomUUID(),
      sheet.id,
    )
    sheets.push({ id: sheet.id, cycleId: cycle.id })
  }
  const inbox = async (index: number, query = "") => {
    const response = await fixture.call(index, `/talent/reviews/sheets?scope=inbox${query}`)
    expect(response.status).toBe(200)
    const page = (await response.json()) as Page
    return { ids: page.data.map((sheet) => sheet.id), next: page.next_offset }
  }
  return { ...fixture, sheets, inbox }
}

test("判断待ちの一覧は、判断できるものと期間で絞ってからページを切る", async () => {
  const f = await submittedFixture(4)
  const ids = f.sheets.map((sheet) => sheet.id)
  expect(await f.inbox(1)).toEqual({ ids, next: null })
  // 先頭の二件を判断すると、もう一人の承認を待つ間も、判断した人の一覧からは外れる。
  for (const id of ids.slice(0, 2)) {
    await f.change(
      1,
      {
        operation: "decide",
        action: "approve",
        target: await f.target(id),
        expected_revision: 2,
        reason: "確認",
      },
      crypto.randomUUID(),
      id,
    )
  }
  expect(await f.inbox(1, "&limit=1")).toEqual({ ids: [ids[2]], next: 1 })
  expect(await f.inbox(1, "&limit=1&offset=1")).toEqual({ ids: [ids[3]], next: null })
  expect(await f.inbox(1, "&limit=1&offset=2")).toEqual({ ids: [], next: null })
  expect(await f.inbox(2, "&limit=3")).toEqual({ ids: ids.slice(0, 3), next: 3 })
  const last = `&cycle_id=${f.sheets[3]!.cycleId}&limit=1`
  expect(await f.inbox(1, last)).toEqual({ ids: [ids[3]], next: null })
  expect(await f.inbox(1, `${last}&offset=1`)).toEqual({ ids: [], next: null })
})

test("判断できるシートが百件より後ろにあっても、最初のページに載せる", async () => {
  const f = await submittedFixture(101)
  const last = f.sheets[100]!
  expect(await f.inbox(1, `&cycle_id=${last.cycleId}&limit=1`)).toEqual({
    ids: [last.id],
    next: null,
  })
})

test("判断できるかを読めなかったシートを、判断待ちから黙って外さない", async () => {
  const f = await submittedFixture(1)
  const unreadable = vi
    .spyOn(PrepareProcedureDecision.prototype, "execute")
    .mockResolvedValue(new UnexpectedError("database unavailable"))
  const response = await f.call(1, "/talent/reviews/sheets?scope=inbox")
  unreadable.mockRestore()

  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ code: "review_inbox_unavailable" })
})
