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

test("未指定の名前や不正な版番号を登録に使わない", async () => {
  for (const revision of ["", " ", "1e2", "0x10", "9007199254740993"]) {
    const argv = [...required]
    argv[3] = revision
    const result = await runCliInProcess(argv)
    expect(result.status, revision).toBe(400)
    expect(result.requests).toHaveLength(0)
  }
  const missingName = await runCliInProcess(required.filter((value) => value !== "Example Person"))
  expect(missingName.status).toBe(400)
  expect(missingName.requests).toHaveLength(0)
})

test("従業員コードを一つのパス要素として送り、版番号を丸めない", async () => {
  const code = "研究/開発\\部?#%2F"
  const path = "/api/company/employee-directory/" + encodeURIComponent(code)
  const shown = await runCliInProcess(["employees", "show", code])
  expect(shown.requests[0]).toMatchObject({ path, query: {} })
  const update = [
    "employees",
    "update",
    code,
    "--name",
    "Example",
    "--employee-id",
    "1",
    "--company-revision",
    "0",
    "--effective-on",
    "2026-01-01",
    "--idempotency-key",
    crypto.randomUUID(),
    "--reason",
    "Update",
    "--person-revision",
  ]
  const updated = await runCliInProcess([...update, "1"])
  expect(updated.requests[0]).toMatchObject({
    path,
    query: {},
    body: { profile: { organizationRevision: 0, personRevision: 1 } },
  })
  const invalid = await runCliInProcess([...update, "9007199254740993"])
  expect(invalid.status).toBe(400)
  expect(invalid.requests).toHaveLength(0)
})

test("人事状態と履歴でもコードで URL の経路を変えない", async () => {
  for (const [command, resource] of [
    ["state", "state"],
    ["timeline", "events"],
  ] as const) {
    const code = "研究/開発\\部?#%2F"
    const run = await runCliInProcess(["employees", command, "--code", code])
    expect(run.requests[0]).toMatchObject({
      path: "/api/company/employee-lifecycle/" + encodeURIComponent(code) + "/" + resource,
      query: {},
    })
    const invalid = await runCliInProcess(["employees", command, "--code", ".."])
    expect(invalid.status).toBe(400)
    expect(invalid.requests).toHaveLength(0)
  }
})
