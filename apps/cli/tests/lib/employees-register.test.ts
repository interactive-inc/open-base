import { expect, test } from "vitest"
import { runCliInProcess } from "@/tests/support/run-cli-in-process"

const required = [
  "employees",
  "register",
  "--company-revision",
  "3",
  "--code",
  "E900",
  "--name",
  "Example Person",
  "--hire-on",
  "2026-01-01",
  "--employment-type",
  "FULL_TIME",
  "--email",
  "you@example.com",
]

test("ロールは選んだときだけ送り、省くとロールを付けない登録になる", async () => {
  const without = await runCliInProcess(required)
  const given = await runCliInProcess([...required, "--role", "hr"])

  expect([without.status, given.status]).toEqual([200, 200])
  expect(without.requests[0]).toMatchObject({
    method: "POST",
    path: "/api/company/employee-registrations",
    body: { code: "E900", role: null },
  })
  expect(given.requests[0]).toMatchObject({ body: { code: "E900", role: "hr" } })
})
