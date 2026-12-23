import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SystemIdentityCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-identity-catalog.repository"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { expect, test } from "vitest"

// 認証方式の名前と並ぶ行は ID を変数で渡す。
const secondIdentity = "874fda28-9acd-46ea-b25a-a8d278d4c5b6"
const fourthIdentity = "e3f97e43-bf6d-4aa9-932f-8ab67c9187af"

test("Accountごとに優先する有効なIdentity emailを1件返す", async () => {
  const fixture = await SystemSessionTestContext.create()
  const firstAccountId = new AccountIdValue({ value: "ea233ed4-e265-46f4-b6e2-ec8b664fd423" }).value
  const secondAccountId = new AccountIdValue({ value: "8576d066-61d5-4d76-a494-901491c6fe34" })
    .value

  await execSql(
    fixture.database,
    `
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
    VALUES
      ('ea233ed4-e265-46f4-b6e2-ec8b664fd423', 'active', 0, 1, 1),
      ('8576d066-61d5-4d76-a494-901491c6fe34', 'active', 0, 1, 1);

    INSERT INTO system_identity_bindings
      (id, account_id, provider, subject, created_at, activated_at, revoked_at)
    VALUES
      ('d439d4b2-b84d-4f9b-9d30-83fd26d2cf13', 'ea233ed4-e265-46f4-b6e2-ec8b664fd423', 'oidc', 'd439d4b2-b84d-4f9b-9d30-83fd26d2cf13', 1, 1, NULL),
      ('${secondIdentity}', 'ea233ed4-e265-46f4-b6e2-ec8b664fd423', 'password', '${secondIdentity}', 2, 2, NULL),
      ('e5b0346d-fffb-443c-b7cd-a2c5639a4a22', 'ea233ed4-e265-46f4-b6e2-ec8b664fd423', 'oidc', 'e5b0346d-fffb-443c-b7cd-a2c5639a4a22', 3, 3, 4),
      ('${fourthIdentity}', '8576d066-61d5-4d76-a494-901491c6fe34', 'password', '${fourthIdentity}', 1, 1, NULL);

    INSERT INTO system_identity_profiles
      (identity_id, email, email_verified, can_receive_email, last_used_at, updated_at)
    VALUES
      ('d439d4b2-b84d-4f9b-9d30-83fd26d2cf13', 'unverified@example.test', 0, 1, 10, 10),
      ('${secondIdentity}', 'verified@example.test', 1, 1, 5, 5),
      ('e5b0346d-fffb-443c-b7cd-a2c5639a4a22', 'revoked@example.test', 1, 1, 20, 20),
      ('${fourthIdentity}', 'second@example.test', 1, 1, 1, 1);
  `,
  )

  const result = await new SystemIdentityCatalogRepository(
    createContext(fixture.context.env.DB),
  ).primaryEmailsForAccounts([firstAccountId, secondAccountId])

  expect(result).not.toBeInstanceOf(Error)
  expect(result instanceof Error ? [] : [...result]).toEqual([
    [secondAccountId, "second@example.test"],
    [firstAccountId, "verified@example.test"],
  ])
})
