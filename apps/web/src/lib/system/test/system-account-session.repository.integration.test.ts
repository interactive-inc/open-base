import { AccountSessionService } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import { describe, expect, test } from "vitest"

const accountSessionService = new AccountSessionService()

const accountId = zAccountId.parse("d5858208-e680-4db8-a05d-8bf4f900c24e")

function repository(
  account: Awaited<ReturnType<SystemAccountRepository["find"]>>,
): Pick<SystemAccountRepository, "find"> {
  return { find: async () => account }
}

function account(status: "active" | "suspended" | "locked", tokenVersion: number) {
  return AccountEntity.create({
    id: accountId,
    status,
    tokenVersion,
    createdAt: new Date(100),
    updatedAt: new Date(200),
  })
}

describe("resolveAccountSession", () => {
  test("active AccountEntityと同じtoken versionのSessionを許可する", async () => {
    const resolved = accountSessionService.resolve(
      await repository(account("active", 3)).find(accountId),
      3,
    )

    expect(resolved).toMatchObject({ kind: "accepted", account: { id: accountId } })
  })

  test.each([
    ["suspended", 3, 3, "account_inactive"],
    ["locked", 3, 3, "account_inactive"],
    ["active", 4, 3, "token_version_mismatch"],
  ] as const)(
    "canonical AccountEntityがSessionを拒否する理由を維持する",
    async (status, accountTokenVersion, sessionTokenVersion, reason) => {
      const resolved = accountSessionService.resolve(
        await repository(account(status, accountTokenVersion)).find(accountId),
        sessionTokenVersion,
      )

      expect(resolved).toEqual({ kind: "rejected", reason })
    },
  )

  test("canonical AccountEntityが存在しなければ拒否する", async () => {
    const resolved = accountSessionService.resolve(await repository(null).find(accountId), 0)

    expect(resolved).toEqual({ kind: "rejected", reason: "account_not_found" })
  })

  test("repository Errorを認証拒否へ畳まず呼出元へ返す", async () => {
    const readError = new Error("database unavailable")
    const resolved = accountSessionService.resolve(await repository(readError).find(accountId), 0)

    expect(resolved).toBe(readError)
  })
})
