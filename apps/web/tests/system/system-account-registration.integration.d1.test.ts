import { createContext } from "@open-base/core/lib/database/create-context"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

async function fixture() {
  const database = await createLocalD1Database({ schema: "" })
  await execSql(
    database,
    `
    CREATE TABLE system_identity_profiles (identity_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE system_identity_bindings (id TEXT PRIMARY KEY, account_id TEXT, provider TEXT,
      subject TEXT, activated_at INTEGER, revoked_at INTEGER);
    CREATE TABLE system_iam_roles (id TEXT PRIMARY KEY, key TEXT);
    CREATE TABLE system_accounts (id TEXT PRIMARY KEY, created_at INTEGER);
    CREATE TABLE system_role_bindings (account_id TEXT, role_id TEXT, resource_type TEXT,
      created_at INTEGER, revoked_at INTEGER);
    INSERT INTO system_accounts VALUES ('account', 100);
    INSERT INTO system_identity_profiles VALUES ('pending', 'Pending@example.com'),
      ('revoked', 'Revoked@example.com'), ('external', 'External@example.com');
    INSERT INTO system_identity_bindings VALUES
      ('pending', 'account', 'passkey', 'account', NULL, NULL),
      ('revoked', 'revoked-account', 'password', 'revoked@example.com', 0, 1),
      ('external', 'account', 'oidc', 'external-subject', 0, NULL);
    INSERT INTO system_iam_roles VALUES ('role', 'member');
    INSERT INTO system_role_bindings VALUES ('account', 'role', NULL, 100, NULL);
  `,
  )
  return { env: { DB: database } }
}

test("登録済みメールは大文字小文字を区別せず、未有効・失効済みのIdentityも重複になる", async () => {
  const context = await fixture()
  const provisioning = new SystemAccountProvisioning(createContext(context))
  expect(await provisioning.hasRegisteredEmail("pending@example.com")).toBe(true)
  expect(await provisioning.hasRegisteredEmail("REVOKED@example.com")).toBe(true)
  expect(await provisioning.hasRegisteredEmail("missing@example.com")).toBe(false)
})

test("登録の再送はパスキー有効化前でも照合でき、別の認証方式やsubjectとは一致しない", async () => {
  const context = await fixture()
  const provisioning = new SystemAccountProvisioning(createContext(context))
  const input = {
    accountId: "account",
    roleKey: "member",
    provider: "passkey" as const,
    subject: null,
  }
  expect(await provisioning.readRegistration(input)).toEqual({
    email: "Pending@example.com",
    hasExpectedRole: true,
  })
  expect(await provisioning.readRegistration({ ...input, provider: "password" })).toEqual({
    email: null,
    hasExpectedRole: true,
  })
  expect(
    await provisioning.readRegistration({
      ...input,
      provider: "oidc",
      subject: "different",
    }),
  ).toEqual({
    email: null,
    hasExpectedRole: true,
  })
  expect(
    await provisioning.readRegistration({
      ...input,
      provider: "oidc",
      subject: "external-subject",
    }),
  ).toEqual({
    email: "External@example.com",
    hasExpectedRole: true,
  })
})

test("失効したIdentityと限定範囲・失効済みRoleは登録の一致に使わない", async () => {
  const context = await fixture()
  const provisioning = new SystemAccountProvisioning(createContext(context))
  const input = {
    accountId: "account",
    roleKey: "member",
    provider: "passkey" as const,
    subject: null,
  }
  await context.env.DB.prepare("UPDATE system_role_bindings SET resource_type = 'example'").run()
  expect(await provisioning.readRegistration(input)).toEqual({
    email: "Pending@example.com",
    hasExpectedRole: false,
  })
  await context.env.DB.prepare(
    "UPDATE system_role_bindings SET resource_type = NULL, revoked_at = 1",
  ).run()
  expect(await provisioning.readRegistration(input)).toEqual({
    email: "Pending@example.com",
    hasExpectedRole: false,
  })
  expect(
    await provisioning.readRegistration({
      ...input,
      accountId: "revoked-account",
      provider: "password",
    }),
  ).toEqual({ email: null, hasExpectedRole: false })
})

test("ロールを付けない登録は、登録と同時に付いたロールが無いときだけ一致する", async () => {
  const context = await fixture()
  const provisioning = new SystemAccountProvisioning(createContext(context))
  const input = { accountId: "account", roleKey: null, provider: "passkey" as const, subject: null }
  expect(await provisioning.readRegistration(input)).toMatchObject({ hasExpectedRole: false })
  await context.env.DB.prepare("UPDATE system_role_bindings SET created_at = 101").run()
  expect(await provisioning.readRegistration(input)).toMatchObject({ hasExpectedRole: true })
  await context.env.DB.prepare("DELETE FROM system_role_bindings").run()
  expect(await provisioning.readRegistration(input)).toMatchObject({ hasExpectedRole: true })
})

test("保存先の障害は未登録扱いにせずエラーとして返す", async () => {
  const context = { env: { DB: await createLocalD1Database({ schema: "" }) } }
  const provisioning = new SystemAccountProvisioning(createContext(context))
  expect(await provisioning.hasRegisteredEmail("you@example.com")).toBeInstanceOf(Error)
  expect(
    await provisioning.readRegistration({
      accountId: "account",
      roleKey: "member",
      provider: "passkey",
      subject: null,
    }),
  ).toBeInstanceOf(Error)
})
