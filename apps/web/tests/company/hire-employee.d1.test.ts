import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { InitialAccountProfile } from "@open-base/core/company/profile/interface/operations/initial-account-profile"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { SystemPasskeyEnrollment } from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import { execSql } from "@tests/system/exec-sql.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { FindCompletedEmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-employee-registration.adapter"
import { HireEmployee } from "@open-base/core/company/personnel/application/hire-employee"
import { EmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-registration.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

const ACTOR_ACCOUNT_ID = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const EMPLOYEE_ACCOUNT_ID = "d5858208-e680-4db8-a05d-8bf4f900c24e"
const IDEMPOTENCY_KEY = "0b7f1e2d-3c4b-4a59-8e6f-7a8b9c0d1e2f"
const action: Extract<PersonnelActionInput, { kind: "hire" }> = {
  kind: "hire",
  employmentType: "FULL_TIME",
  employeeCode: "E900",
  employeeName: "Example Person",
  eventOn: CalendarDateValue.restore("2026-01-01"),
  departmentCode: null,
  positionTitle: null,
  managerEmployeeCode: null,
}

/** 完了済みの登録だけを置いた最小のSystem・Company表で、再送の照合を検査する。 */
async function createRegisteredContext() {
  const database = await createLocalD1Database({ schema: "" })
  const fingerprint = await new FingerprintPersonnelActionService().fingerprint(
    "prospective:E900",
    action,
    3,
  )
  await execSql(
    database,
    `CREATE TABLE system_iam_roles (id TEXT PRIMARY KEY, key TEXT, kind TEXT, resource_type TEXT,
       name TEXT, description TEXT, created_at INTEGER, updated_at INTEGER);
     CREATE TABLE system_iam_role_permissions (role_id TEXT, permission_key TEXT);
     CREATE TABLE system_role_bindings (id TEXT PRIMARY KEY, account_id TEXT, role_id TEXT,
       resource_type TEXT, resource_id TEXT, created_at INTEGER, revoked_at INTEGER);
     CREATE TABLE system_identity_bindings (id TEXT PRIMARY KEY, account_id TEXT, provider TEXT,
       subject TEXT, created_at INTEGER, activated_at INTEGER, revoked_at INTEGER);
     CREATE TABLE system_identity_profiles (identity_id TEXT PRIMARY KEY, email TEXT);
     CREATE TABLE company_personnel_actions (id TEXT PRIMARY KEY, employee_id TEXT, kind TEXT,
       payload_fingerprint TEXT, recorded_by_account_id TEXT, operation_id TEXT);
     CREATE TABLE company_resource_revisions (organization_id TEXT, resource_type TEXT,
       resource_id TEXT, revision INTEGER, command_id TEXT, attributes_json TEXT);
     CREATE TABLE company_account_employee_resource_bindings (employee_id TEXT, account_id TEXT);
     INSERT INTO system_iam_roles VALUES
       ('1f178fc9-9b4d-4247-8dc8-8f1344bf445d', 'company:member', 'managed', NULL, 'Member', NULL, 0, 0);
     INSERT INTO system_iam_role_permissions VALUES
       ('1f178fc9-9b4d-4247-8dc8-8f1344bf445d', 'employee:read');
     INSERT INTO system_role_bindings VALUES
       ('b63cf0e2-c63e-4834-8bc0-840f72f13aa4', '${EMPLOYEE_ACCOUNT_ID}',
        '1f178fc9-9b4d-4247-8dc8-8f1344bf445d', NULL, NULL, 0, NULL);
     INSERT INTO system_identity_bindings VALUES
       ('a5a88835-2a43-4022-bc5c-370a679ccb3c', '${EMPLOYEE_ACCOUNT_ID}', 'passkey',
        '${EMPLOYEE_ACCOUNT_ID}', 0, 0, NULL);
     INSERT INTO system_identity_profiles VALUES
       ('a5a88835-2a43-4022-bc5c-370a679ccb3c', 'you@example.com');
     INSERT INTO company_resource_revisions VALUES
       ('${COMPANY_DEFAULT_ORGANIZATION_ID}', 'employee', 'employee-1', 1, 'initial-workforce:action-1',
        '{"personId":"person:employee-1","employeeCode":"E900"}'),
       ('${COMPANY_DEFAULT_ORGANIZATION_ID}', 'person', 'person:employee-1', 1, 'initial-workforce:action-1',
        '{"officialName":"Example Person","email":"you@example.com","phone":null}');
     INSERT INTO company_account_employee_resource_bindings VALUES ('employee-1', '${EMPLOYEE_ACCOUNT_ID}');`,
  )
  await database
    .prepare(
      "INSERT INTO company_personnel_actions VALUES ('action-1', 'employee-1', 'hire', ?1, ?2, ?3)",
    )
    .bind(fingerprint, ACTOR_ACCOUNT_ID, IDEMPOTENCY_KEY)
    .run()
  const session = new CompanySessionValue({
    accountId: zAccountId.parse(ACTOR_ACCOUNT_ID),
    employeeId: restoreOpaqueWorkforceId("employee", "employee-actor"),
    employmentStatus: "ACTIVE",
    permissions: new Set([
      "employee:create",
      "employee:lifecycle:apply",
      "account:manage",
      "iam:write",
      "employee:assign_role",
      "employee:read",
    ]),
    roleKeys: [],
  })
  const now = new Date("2026-01-02T00:00:00.000Z")
  const execution = createContext(database, () => now)
  const context = {
    env: { ...execution.env, COMPANY_TIME_ZONE: "Asia/Tokyo", NOW: now.toISOString() },
    var: execution.var,
  }
  const employees = new CompanyEmployeeDirectory(context)
  const completion = new PersonnelActionCompletionAdapter(context)
  const persistence = new PersonnelActionPersistenceAdapter(context)
  const profile = new InitialAccountProfile(context)
  const provisioning = new SystemAccountProvisioning(context)
  const enrollment = new SystemPasskeyEnrollment(context)
  const hireEmployee = new HireEmployee(context, {
    completedRegistration: new FindCompletedEmployeeRegistrationAdapter(context),
    employees,
    completion,
    persistence,
    registration: new EmployeeRegistrationAdapter(context),
    profile,
    provisioning,
    enrollment,
  })
  const register = () =>
    hireEmployee.execute({
      session,
      signInMethod: "passkey",
      action,
      expectedCompanyRevision: 3,
      email: "you@example.com",
      roleKey: "member",
      idempotencyKey: IDEMPOTENCY_KEY,
      now,
    })
  return { database, register }
}

test("再送は完了済みの登録を返し、パスキー招待を発行し直さない", async () => {
  const c = await createRegisteredContext()
  const first = await c.register()
  const second = await c.register()

  expect(first).toMatchObject({
    code: "E900",
    email: "you@example.com",
    replayed: true,
    passkeyEnrollment: null,
  })
  expect(second).toEqual(first)
})

test("登録内容が異なる再送は冪等keyの競合として拒否する", async () => {
  const c = await createRegisteredContext()
  await c.database
    .prepare("UPDATE company_personnel_actions SET payload_fingerprint = 'other' WHERE id = ?1")
    .bind("action-1")
    .run()

  expect(await c.register()).toMatchObject({ code: "idempotency_conflict" })
})
