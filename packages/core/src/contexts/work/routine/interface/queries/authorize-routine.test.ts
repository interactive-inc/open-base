import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import { afterEach, expect, test, vi } from "vitest"
import { AuthorizeRoutine } from "@open-base/core/work/routine/interface/queries/authorize-routine"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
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
  accountId: new AccountIdValue({ value: crypto.randomUUID() }).value,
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
  })
  expect(result).toMatchObject({ constructor: ForbiddenError, code: "routine_forbidden" })
})

test("記録を許可した機械の権限ガードを返す", async () => {
  const guard = fakeWriteEffect({ kind: "authorization" })
  vi.spyOn(AuthorizeSystemRead.prototype, "execute").mockResolvedValue({
    permissionKeys: new Set(["routine:record"]),
    principalId: null,
    principalKind: null,
    assertions: () => [guard],
  })
  const authorize = new AuthorizeRoutine(context)
  const result = await authorize.execute({
    authentication,
    permission: "routine:record",
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.guards).toEqual([guard])
  expect(result.machine).toBe(true)
})
