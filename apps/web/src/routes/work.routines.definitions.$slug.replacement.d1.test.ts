import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

test("定義の置き換えは業務定義の管理の権限を求め、移した件数を監査に残す", async () => {
  const { call, grant, fixture, db } = await employedApiFixture("/work/routines/", "routine", [
    "routine:read",
    "routine:record",
  ])
  const owner = fixture.people[0]!
  const send = async (path: string, body?: unknown) => {
    const response = await call(path, body)
    return { status: response.status, body: (await response.json()) as Record<string, unknown> }
  }
  const define = (slug: string) => ({
    slug,
    expected_revision: 0,
    name: "Work",
    description: "",
    owner_employee_id: owner.employeeId,
    status: "active",
    reason: "Register work",
  })
  const replacement = {
    expected_revision: 1,
    target_slug: "example-new",
    target_expected_revision: 1,
  }
  expect((await send("definitions/example-old/replacement", replacement)).status).toBe(403)
  await grant("routine:manage").run()
  expect((await send("definitions", define("example-old"))).status).toBe(200)
  expect((await send("definitions", define("example-new"))).status).toBe(200)
  expect(
    (
      await send("runs", {
        id: crypto.randomUUID(),
        slug: "example-old",
        definition_revision: 1,
        started_at: "2026-11-04T00:00:00.000Z",
        finished_at: "2026-11-04T00:01:00.000Z",
        outcome: "succeeded",
        summary: "Completed",
      })
    ).status,
  ).toBe(200)
  expect(
    await send("definitions/example-old/replacement", {
      ...replacement,
      target_slug: "example-old",
    }),
  ).toMatchObject({ status: 409 })
  expect(await send("definitions/example-old/replacement", replacement)).toEqual({
    status: 200,
    body: {
      slug: "example-old",
      replaced_by: "example-new",
      replaced_by_revision: 1,
      moved_runs: 1,
      deleted_revisions: 1,
    },
  })
  expect((await send("definitions/example-old/replacement", replacement)).status).toBe(404)
  const audit = await db
    .prepare(
      "SELECT target_id, json_extract(metadata_json, '$.moved_runs') AS moved FROM system_audit_events WHERE action = 'work_execution.definition_replaced'",
    )
    .all<{ target_id: string; moved: number }>()
  expect(audit.results).toEqual([{ target_id: "example-old", moved: 1 }])
})
