import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemFactory } from "@/api/http/system/system-factory"
import { POST } from "@/routes/system.accounts.$accountId.passkey-enrollments"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const actorAccountId = new AccountIdValue({ value: testAccountId("passkey-reissue-actor") }).value
const targetAccountId = new AccountIdValue({ value: testAccountId("passkey-reissue-target") }).value
const jwtSecret = "passkey-reissue-test-jwt-secret"
const now = new Date("2026-01-01T00:00:00.000Z")

/** 管理者と相手に、別々のロールで権限を持たせる。どちらもパスキーのIdentityを持ち、相手には使っていない招待がある。 */
async function createFixture(
  permissions: Readonly<{ actor: ReadonlyArray<string>; target: ReadonlyArray<string> }>,
) {
  const fixture = await SystemSessionTestContext.create()
  for (const [name, accountId, keys] of [
    ["actor", actorAccountId, permissions.actor],
    ["target", targetAccountId, permissions.target],
  ] as const) {
    const roleId = testLiteralId(`passkey-reissue-role-${name}`)
    const identityId = testLiteralId(`passkey-reissue-identity-${name}`)
    await execSql(
      fixture.database,
      `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
         VALUES ('${accountId}', 'active', 0, 0, 0);
       INSERT INTO system_identity_bindings (id, account_id, provider, subject, created_at, activated_at)
         VALUES ('${identityId}', '${accountId}', 'passkey', '${accountId}', 0, 0);
       INSERT INTO system_identity_profiles (identity_id, email, email_verified, updated_at)
         VALUES ('${identityId}', '${name}@example.com', 1, 0);
       INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
         VALUES ('${roleId}', 'custom:${name}', 'custom', 'Example', 0, 0);
       ${keys.map((key) => `INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES ('${roleId}', '${key}');`).join("\n")}
       INSERT INTO system_role_bindings (id, account_id, role_id, created_at)
         VALUES ('${testLiteralId(`passkey-reissue-binding-${name}`)}', '${accountId}', '${roleId}', 0);`,
    )
  }
  await fixture.database
    .prepare(
      `INSERT INTO system_passkey_enrollments (id, account_id, identity_id, token_hash, reason, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, 'recovery', 0, ?5)`,
    )
    .bind(
      testLiteralId("passkey-reissue-invitation"),
      targetAccountId,
      testLiteralId("passkey-reissue-identity-target"),
      "a".repeat(64),
      now.getTime() + 60_000,
    )
    .run()

  const applications = createSystemSessionApplications({
    context: fixture.context,
    jwtSecret,
    sessionTtlMilliseconds: 604_800_000,
  })
  if (applications instanceof Error) {
    throw applications
  }
  const issuance = requireIssuedSystemSession(
    await applications.issue.execute({
      accountId: actorAccountId,
      tokenVersion: 0,
      now: new Date(),
      auditContext: { authorizationJson: null, metadataJson: null },
    }),
  )
  const stepUpToken = await seedSystemStepUpGrant(fixture, actorAccountId, now)
  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (context, next) => {
      context.set("now", () => now)
      await next()
    })
    .post("/system/accounts/:accountId/passkey-enrollments", ...POST)

  return {
    database: fixture.database,
    issue: (accountId: string, database = fixture.database) =>
      app.request(
        `/system/accounts/${accountId}/passkey-enrollments`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${issuance.accessToken}`,
            "x-system-step-up": stepUpToken,
          },
        },
        { DB: database, JWT_SECRET: jwtSecret },
      ),
    /** 相手の招待と、発行の監査の数。 */
    async stored() {
      return {
        invitations: (
          await fixture.database
            .prepare(
              "SELECT reason, issued_by_account_id, revoked_at FROM system_passkey_enrollments WHERE account_id = ?1 ORDER BY created_at",
            )
            .bind(targetAccountId)
            .all()
        ).results,
        audits: await fixture.database
          .prepare(
            "SELECT count(*) AS total FROM system_audit_events WHERE target_id = ?1 AND action = 'auth.passkey_enrollment.issued'",
          )
          .bind(targetAccountId)
          .first<number>("total"),
      }
    },
  }
}

const untouched = {
  invitations: [{ reason: "recovery", issued_by_account_id: null, revoked_at: null }],
  audits: 0,
}

test.each([
  ["相手の権限を全て持つ管理者", ["iam:write", "records:write"]],
  ["全体の管理者", ["system:admin"]],
])("%sは招待を発行し直せ、前の招待を失効させて監査を残す", async (_name, actor) => {
  const fixture = await createFixture({ actor, target: ["records:write"] })

  expect((await fixture.issue(targetAccountId)).status).toBe(201)
  expect(await fixture.stored()).toEqual({
    invitations: [
      { reason: "recovery", issued_by_account_id: null, revoked_at: now.getTime() },
      { reason: "reissue", issued_by_account_id: actorAccountId, revoked_at: null },
    ],
    audits: 1,
  })
})

test("相手より弱い管理者には発行せず、前の招待も監査も変えない。自分の招待は発行し直せる", async () => {
  const fixture = await createFixture({ actor: ["iam:write"], target: ["records:write"] })

  expect((await fixture.issue(targetAccountId)).status).toBe(403)
  expect(await fixture.stored()).toEqual(untouched)
  expect((await fixture.issue(actorAccountId)).status).toBe(201)
})

test("読んだ後に権限を外された管理者には発行しない", async () => {
  const fixture = await createFixture({
    actor: ["iam:write", "records:write"],
    target: ["records:write"],
  })
  const interrupted = interruptLocalD1(fixture.database, /UPDATE system_passkey_enrollments/, () =>
    fixture.database
      .prepare("UPDATE system_role_bindings SET revoked_at = 1 WHERE account_id = ?1")
      .bind(actorAccountId)
      .run(),
  )

  expect((await fixture.issue(targetAccountId, interrupted)).status).toBe(403)
  expect(await fixture.stored()).toEqual(untouched)
})
