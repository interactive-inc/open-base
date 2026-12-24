import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { execSql } from "@tests/system/exec-sql.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { FindCompletedEmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-employee-registration.adapter"
import { HireEmployee } from "@open-base/core/company/personnel/application/hire-employee"
import { EmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-registration.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { employedApiFixture } from "@tests/employed-api"

type PersonnelActionInput = PersonnelActionInputValue["action"]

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
  const fingerprint = await new FingerprintPersonnelActionService().fingerprint({
    employee: "prospective:E900",
    action,
    expected: { company: 3, employee: 0, organization: null },
  })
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
       ('${CompanyOrganizationIdValue.DEFAULT}', 'employee', 'employee-1', 1, 'initial-workforce:action-1',
        '{"personId":"person:employee-1","employeeCode":"E900"}'),
       ('${CompanyOrganizationIdValue.DEFAULT}', 'person', 'person:employee-1', 1, 'initial-workforce:action-1',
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
    accountId: new AccountIdValue({ value: ACTOR_ACCOUNT_ID }).value,
    employeeId: WorkforceIdValue.restoreOpaque("employee", "employee-actor"),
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
  const completion = new PersonnelActionCompletionAdapter(context)
  const persistence = new PersonnelActionPersistenceAdapter(context)
  const hireEmployee = new HireEmployee(context, {
    completedRegistration: new FindCompletedEmployeeRegistrationAdapter(context),
    completion,
    persistence,
    registration: new EmployeeRegistrationAdapter(context),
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

/** 会社の管理者が、外部認証の配備へ登録の要求を送る。 */
async function createRegistrationApi() {
  const api = await employedApiFixture("/company/", "", [], 0, {}, async (database) => {
    // 配属先にできる組織が要るので、配属の試験の組み立てを使う。
    const company = await createCompanyAssignmentResourceTestContext(database)
    return { ...company, write: company.writeRevision }
  })
  await api.db
    .prepare(
      `INSERT INTO system_role_bindings (id, account_id, role_id, created_at)
       SELECT ?1, ?2, id, 0 FROM system_iam_roles WHERE key = 'company:root'`,
    )
    .bind(crypto.randomUUID(), api.person.accountId)
    .run()
  const department = await api.db
    .prepare("SELECT code FROM company_organization_unit_period_versions WHERE kind = 'COMPANY'")
    .first<string>("code")
  const revision = await api.db
    .prepare("SELECT revision FROM company_organizations WHERE id = ?1")
    .bind(CompanyOrganizationIdValue.DEFAULT)
    .first<number>("revision")
  const register = (overrides: Readonly<Record<string, unknown>>) =>
    api.call("employee-registrations", {
      expected_company_revision: revision,
      code: "E900",
      name: "Example Person",
      email: "you@example.com",
      oidc_subject: "example-person",
      role: "member",
      hire_on: api.fixture.at.toISOString().slice(0, 10),
      employment_type: "FULL_TIME",
      ...overrides,
    })
  return { db: api.db, department, register }
}

test("部署か上長が見つからない登録は、理由を付けて409で断る", async () => {
  const api = await createRegistrationApi()
  const department = await api.register({ department_code: "MISSING" })
  const manager = await api.register({
    department_code: api.department,
    manager_employee_code: "MISSING",
  })

  expect([department.status, await department.json()]).toMatchObject([
    409,
    { code: "department_not_active" },
  ])
  expect([manager.status, await manager.json()]).toMatchObject([
    409,
    { code: "manager_not_active" },
  ])
})

test("氏名、従業員コード、主体、メールアドレス、入社日の形が誤った登録は400で断る", async () => {
  const api = await createRegistrationApi()
  const invalid = [
    { name: "Example\tPerson" },
    { code: "E\t900" },
    { oidc_subject: "社員001" },
    { email: `you@${"a".repeat(239)}.example.com` },
    { hire_on: "0000-01-01", department_code: api.department, position_code: "LEAD" },
  ]

  for (const input of invalid) {
    expect({ input, status: (await api.register(input)).status }).toEqual({ input, status: 400 })
  }
})

test("上限の254文字のメールアドレスで登録でき、主体の名前には先頭の200文字を使う", async () => {
  const api = await createRegistrationApi()
  const email = `you@${"a".repeat(238)}.example.com`

  expect((await api.register({ email })).status).toBe(201)
  expect(
    await api.db
      .prepare("SELECT count(*) AS total FROM system_principals WHERE name = ?1")
      .bind(email.slice(0, 200))
      .first<number>("total"),
  ).toBe(1)
})

test("権限を付与できるロールは登録と同時に渡せず、ほかのロールは渡せる", async () => {
  const api = await createRegistrationApi()
  const registrations = () =>
    api.db
      .prepare("SELECT count(*) AS total FROM company_employees WHERE employee_code = 'E900'")
      .first<number>("total")
  const refused = await api.register({ role: "root" })

  expect([refused.status, await refused.json()]).toMatchObject([403, { code: "forbidden" }])
  expect(await registrations()).toBe(0)
  expect((await api.register({ role: "hr" })).status).toBe(201)
  expect(await registrations()).toBe(1)
})
