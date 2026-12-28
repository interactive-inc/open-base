import { employedApiFixture } from "@tests/employed-api"
import { expect, test } from "vitest"
import { z } from "zod"

test("権限の一覧に、別に配備したアプリの権限を、廃止を除いて登録元を付けて足す", async () => {
  const { call, db } = await employedApiFixture("/system/", "", ["iam:write"])
  await db
    .prepare(`INSERT INTO system_applications
         (id, key, name, permissions_json, revision, created_at, updated_at)
       VALUES ('6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15', 'reports', 'Reports', ?1, 1, 0, 0)`)
    .bind(
      JSON.stringify([
        { key: "app:reports:publish", description: "公開する", retired: true },
        { key: "app:reports:read", description: "読む", retired: false },
      ]),
    )
    .run()

  const response = await call("permission-definitions")
  expect(response.status).toBe(200)
  const body = z
    .object({
      data: z.array(z.object({ key: z.string(), application: z.unknown() })),
      total: z.number(),
    })
    .parse(await response.json())

  expect(body.total).toBe(body.data.length)
  expect(body.data).toContainEqual({ key: "iam:write", application: null })
  expect(body.data.filter((entry) => entry.application !== null)).toEqual([
    { key: "app:reports:read", application: { key: "reports", name: "Reports" } },
  ])
})
