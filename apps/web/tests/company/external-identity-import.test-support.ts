import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { ApplyExternalIdentities } from "@open-base/core/company/profile/application/apply-external-identities"
import { ExternalIdentityImportRepository } from "@open-base/core/company/profile/infrastructure/repositories/external-identity-import.repository"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { systemFactory } from "@/api/http/system/system-factory"
import { POST } from "@/routes/system.machine-sessions"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

type ExternalIdentityImportInput = Omit<
  Parameters<ApplyExternalIdentities["execute"]>[0],
  "actor" | "now"
>

export const EXTERNAL_IMPORT_TEST_SECRET = "external-import-test-signing-secret"

/** 両製品の実migrationと機械session発行を使うCompany同期fixture。 */
export async function createExternalIdentityImportTestContext(
  providerScope = "oidc",
  given?: D1Database,
) {
  const database = given ?? (await createLocalD1Database())
  const now = new Date()
  const accountId = new AccountIdValue({ value: "26c690b3-a723-4977-b299-36862160bfce" }).value
  const credentialId = "a5a88835-2a43-4022-bc5c-370a679ccb3c"
  const rawSecret = "1".repeat(64)
  const hash = await new SystemSecretValue({ value: rawSecret }).hash()
  if (hash instanceof Error) {
    throw hash
  }
  await execSql(
    database,
    `
    INSERT INTO company_organizations (id, revision, name, representative_name, created_at, updated_at)
      SELECT '${CompanyOrganizationIdValue.DEFAULT}', 0, 'Example organization', 'Example representative', 0, 0
      WHERE NOT EXISTS (SELECT 1 FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}');
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
      VALUES ('26c690b3-a723-4977-b299-36862160bfce', 'active', 0, 0, 0);
    INSERT INTO system_principals (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
      VALUES ('4eaf6317-da6a-455b-9025-8f0615ccbeaf', '26c690b3-a723-4977-b299-36862160bfce', 'service', 'Directory synchronization', NULL, 1, 0, 0);
    INSERT INTO system_iam_roles (id, key, kind, resource_type, name, created_at, updated_at)
      VALUES ('ac330a23-4c0c-4f72-8aa8-3c4a92f58ff8', 'custom:import-global', 'custom', NULL, 'Account grants', 0, 0),
        ('8ca6d30f-174b-40e1-870b-df888721f554', 'custom:import-provider', 'custom', 'system:identity_provider', 'Provider writer', 0, 0),
        ('1f178fc9-9b4d-4247-8dc8-8f1344bf445d', 'custom:import-member', 'custom', NULL, 'Imported member', 0, 0);
    INSERT INTO system_iam_role_permissions (role_id, permission_key)
      VALUES ('ac330a23-4c0c-4f72-8aa8-3c4a92f58ff8', 'iam:write'), ('ac330a23-4c0c-4f72-8aa8-3c4a92f58ff8', 'org:read'), ('ac330a23-4c0c-4f72-8aa8-3c4a92f58ff8', 'employee:read'),
        ('8ca6d30f-174b-40e1-870b-df888721f554', 'account:manage'), ('8ca6d30f-174b-40e1-870b-df888721f554', 'employee:write'),
        ('1f178fc9-9b4d-4247-8dc8-8f1344bf445d', 'org:read'), ('1f178fc9-9b4d-4247-8dc8-8f1344bf445d', 'employee:read');
    INSERT INTO system_role_bindings (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
      VALUES ('b63cf0e2-c63e-4834-8bc0-840f72f13aa4', '26c690b3-a723-4977-b299-36862160bfce', 'ac330a23-4c0c-4f72-8aa8-3c4a92f58ff8', NULL, NULL, 0, NULL);
  `,
  )
  await database
    .prepare(`INSERT INTO system_role_bindings
    (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
    VALUES ('721e4694-365f-47cd-8983-0743ec63c76d', '26c690b3-a723-4977-b299-36862160bfce', '8ca6d30f-174b-40e1-870b-df888721f554', 'system:identity_provider', ?1, 0, NULL)`)
    .bind(providerScope)
    .run()
  await database
    .prepare(`INSERT INTO system_machine_credentials
    (id, principal_id, name, secret_hash, status, created_at, updated_at)
    VALUES (?1, '4eaf6317-da6a-455b-9025-8f0615ccbeaf', 'Primary', ?2, 'active', 0, 0)`)
    .bind(credentialId, hash)
    .run()
  const app = systemFactory.createApp().post("/system/machine-sessions", ...POST)
  const response = await app.request(
    "/system/machine-sessions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential_id: credentialId, secret: rawSecret }),
    },
    { DB: database, JWT_SECRET: EXTERNAL_IMPORT_TEST_SECRET, NOW: now.toISOString() },
  )
  if (response.status !== 201) {
    throw new Error(`machine session failed: ${response.status} ${await response.text()}`)
  }
  const token = z.object({ access_token: z.string() }).parse(await response.json()).access_token
  const revision = await database
    .prepare(
      `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .first<number>("revision")
  if (revision === null) {
    throw new Error("missing organization")
  }
  const actor = { accountId, tokenVersion: 0, credentialId, issuedAtMs: now.getTime() }
  const clock = { at: now }
  const applyExternalIdentities = new ApplyExternalIdentities(createContext(database), {
    externalIdentityImportRepository: new ExternalIdentityImportRepository({
      ...createContext(database),
      env: { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" },
    }),
  })
  const application = {
    execute: (command: ExternalIdentityImportInput) =>
      applyExternalIdentities.execute({ ...command, actor, now: clock.at }),
  }
  const input: ExternalIdentityImportInput = {
    commandId: "import:first",
    expectedRevision: revision,
    reason: "Confirmed directory update",
    identities: [
      {
        subject: "external-person-1",
        sourceRevision: 1,
        email: "you@example.com",
        name: "Example Person",
        accountId: null,
        initialRoleId: new IamRoleIdValue({ value: "1f178fc9-9b4d-4247-8dc8-8f1344bf445d" }).value,
        newEmployee: { hireDate: "2026-01-01", employmentType: "PART_TIME" },
      },
    ],
  }
  return { database, actor, token, clock, application, input }
}
