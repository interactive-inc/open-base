import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import { afterEach, expect, test, vi } from "vitest"
import { AuthorizeRoutine } from "@open-base/core/work/routine/interface/queries/authorize-routine"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import {
  createUnitContext,
  fakeWriteEffect,
} from "@open-base/core/lib/database/context.test-support"

afterEach(() => {
  vi.restoreAllMocks()
})

const now = new Date("2026-01-01T00:00:00Z")
const context = createUnitContext(() => now)
const authentication = {
  accountId: zAccountId.parse(crypto.randomUUID()),
  tokenVersion: 1,
  issuedAtMs: now.getTime(),
  expiresAtMs: now.getTime() + 60000,
  machineCredentialId: crypto.randomUUID(),
  identityBindingId: null,
  sessionFamilyId: null,
}

test("管理権限のある機械でも業務定義の管理は許可しない", async () => {
  const authorize = new AuthorizeRoutine(context)
  const result = await authorize.execute({
    authentication,
    permission: "routine:manage",
    requestId: "request",
  })
  expect(result).toMatchObject({ constructor: ForbiddenError, code: "routine_forbidden" })
})

test("記録を許可した機械の権限ガードを保存し、認証アカウントと要求IDを監査する", async () => {
  const guard = fakeWriteEffect({ kind: "authorization" })
  vi.spyOn(AuthorizeSystemRead.prototype, "execute").mockResolvedValue({
    permissionKeys: new Set(["routine:record"]),
    principalId: null,
    assertions: () => [guard],
  })
  vi.spyOn(OpenAuditWriter.prototype, "prepareAppend").mockImplementation((event) => {
    expect(event.actorAccountId).toBe(authentication.accountId)
    expect(event.metadataJson).toBe(JSON.stringify({ revision: 2, request_id: "request" }))
    return [fakeWriteEffect({ kind: "event" }), fakeWriteEffect({ kind: "receipt" })]
  })
  const authorize = new AuthorizeRoutine(context)
  const result = await authorize.execute({
    authentication,
    permission: "routine:record",
    requestId: "request",
  })
  if (result instanceof ApplicationError) throw result
  expect(result.guards).toEqual([guard])
  expect(result.machine).toBe(true)
  expect(result.audit("work_execution", crypto.randomUUID(), 2)).toHaveLength(2)
})
