import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

test("自分の判断を期間と手続きを決めて任せ、重なりを断り、任せた本人だけが取り消す", async () => {
  const { call, fixture } = await employedApiFixture("/", "health", [], 1)
  await prepareReview(fixture, call, "purchase_review")
  const path = "company/approval-delegations"
  const as = (index: number, target: string, body?: unknown, method?: "DELETE") =>
    call(
      target,
      body,
      undefined,
      undefined,
      undefined,
      fixture.people[index],
      undefined,
      {},
      method,
    )
  const startsAt = Date.now() + 60_000
  const body = {
    delegate_employee_code: "R3",
    template_code: "purchase_review",
    starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(startsAt + 60_000).toISOString(),
  }

  const created = await as(1, path, body)
  expect(created.status).toBe(201)
  expect(await created.json()).toMatchObject({ ...body, id: 1 })

  const overlapped = await as(1, path, { ...body, template_code: null })
  expect(overlapped.status).toBe(409)
  expect(await overlapped.json()).toMatchObject({ error: "delegation period overlaps" })

  for (const [index, deletable] of [
    [1, true],
    [2, false],
  ] as const) {
    expect(await (await as(index, path)).json()).toMatchObject({
      data: [
        {
          id: 1,
          delegator: { code: "R2" },
          delegate: { code: "R3" },
          template_code: "purchase_review",
          cancelled_at: null,
          can_delete: deletable,
        },
      ],
    })
  }

  expect((await as(2, `${path}/1`, undefined, "DELETE")).status).toBe(404)
  expect((await as(1, `${path}/1`, undefined, "DELETE")).status).toBe(204)
  expect((await as(1, `${path}/1`, undefined, "DELETE")).status).toBe(404)
  expect((await as(1, path, { ...body, template_code: null })).status).toBe(201)
})
