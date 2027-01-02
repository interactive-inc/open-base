import { expect, test } from "vitest"
import { WorkLeaseValue } from "@open-base/core/work/task/domain/values/work-lease.value"

const request = {
  accountId: "a",
  runId: "one",
  assignees: [{ accountId: "a" }, { accountId: "b" }],
  at: new Date(1000),
  durationMs: 500,
  open: true,
  dependenciesSettled: true,
  current: null,
  expectedGenerationId: undefined,
  generationId: "first",
}

test("着手条件と有効期間を満たす担当だけが取得する", () => {
  for (const change of [
    { assignees: [] },
    { open: false },
    { dependenciesSettled: false },
    { at: new Date(NaN) },
    { durationMs: 0 },
    { durationMs: 1.5 },
    { generationId: "" },
    { expectedGenerationId: null },
  ]) {
    expect(WorkLeaseValue.claim({ ...request, ...change })).toBeNull()
  }
  expect(WorkLeaseValue.claim(request)?.expiresAt).toBe(new Date(1500).toISOString())
})

test("同じ実行は短縮せずに延長し、古い世代の延長と解除を拒む", () => {
  const current = WorkLeaseValue.claim(request)!
  const renew = { ...request, current, expectedGenerationId: "first", generationId: "second" }
  expect(WorkLeaseValue.claim({ ...renew, at: new Date(0) })?.expiresAt).toBe(current.expiresAt)
  const next = WorkLeaseValue.claim({ ...renew, at: new Date(1300) })!
  expect(next.expiresAt).toBe(new Date(1800).toISOString())
  expect(WorkLeaseValue.claim({ ...renew, current: next, generationId: "third" })).toBeNull()
  expect(WorkLeaseValue.claim({ ...renew, generationId: "first" })).toBeNull()
  expect(next.release(renew)).toBe(next)
  const release = { ...renew, expectedGenerationId: "second" }
  expect(next.release({ ...release, accountId: "b" })).toBe(next)
  expect(next.release({ ...release, runId: "two" })).toBe(next)
  expect(next.release(release)).toBeNull()
})

test("世代のない既存枠も期限までは同じ人の別実行や他の担当に渡さない", () => {
  const current = new WorkLeaseValue({
    ...request,
    generationId: null,
    expiresAt: new Date(1500).toISOString(),
  })
  const retry = { ...request, current, expectedGenerationId: null }
  expect(WorkLeaseValue.claim({ ...retry, runId: "two" })).toBeNull()
  expect(WorkLeaseValue.claim({ ...retry, accountId: "b" })).toBeNull()
  expect(WorkLeaseValue.claim({ ...retry, accountId: "b", at: new Date(1500) })?.accountId).toBe(
    "b",
  )
  expect(WorkLeaseValue.claim({ ...retry, expectedGenerationId: undefined })).toBeNull()
})
