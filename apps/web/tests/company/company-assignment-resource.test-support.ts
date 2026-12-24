import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createDirectPersonnelAction } from "@/api/http/company/create-direct-personnel-action"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { expect } from "vitest"
import { Hono } from "hono"
import { hc } from "hono/client"
import { z } from "zod"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyHTTPException } from "@/api/http/company/errors"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import * as changes from "@/routes/company.organization-changes"
import * as executions from "@/routes/company.personnel-action-executions"
import * as employments from "@/routes/company.employments"
import * as employees from "@/routes/company.employees"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type PersonnelActionInput = PersonnelActionInputValue["action"]

export async function createCompanyAssignmentResourceTestContext(databaseOverride?: D1Database) {
  const base = await createGovernanceTaskTestContext(databaseOverride)
  // 公開の直接発令は、入口で検証したtoken版と現在の権限を保存時にも使う。
  await base.database
    .prepare(`INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
    SELECT role_id, 'employee:lifecycle:apply' FROM system_role_bindings WHERE account_id = ?1
      AND resource_type IS NULL AND resource_id IS NULL`)
    .bind(base.creator.accountId)
    .run()
  let actor: CompanyActorValue | undefined = CompanyActorValue.restore({
    ...base.creator,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:read", "company:write"],
    permissions: COMPANY_PERMISSION_KEYS,
  })
  const app = new Hono<CompanyHttpEnvironment>()
  app.use("*", async (context, next) => {
    if (actor !== undefined) {
      context.set("companyActor", actor)
    }
    context.set("accountTokenVersion", 0)
    context.set("now", () => base.at)
    context.set("wallTime", () => Date.now())
    context.set("uuid", () => crypto.randomUUID())
    context.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
    context.set("companyClock", context.var.now)
    context.set("database", base.context.var.database)
    context.set("auditContext", base.context.var.auditContext)
    await next()
  })
  app.onError((error, context) => {
    if (!(error instanceof CompanyHTTPException)) {
      throw error
    }
    return context.json({ code: error.code }, error.status)
  })
  const routes = app
    .post("/changes", ...changes.POST)
    .post("/employees", ...employees.POST)
    .post("/executions", ...executions.POST)
    .post("/employments", ...employments.POST)
  const client = hc<typeof routes>("http://localhost", {
    fetch: async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
      routes.request(input, init, base.context.env),
  })
  const root = {
    id: (
      await publishCompanyRoot(base.database, {
        actorAccountId: base.creator.accountId,
        recordedAt: base.at.getTime(),
      })
    ).organizationUnitId,
  }
  const employeeId = base.people[0]!.employeeId
  const employment = await base.database
    .prepare("SELECT id FROM company_employments WHERE employee_id = ?")
    .bind(employeeId)
    .first<{ id: string }>()
  if (employment === null) {
    throw new Error("employment missing")
  }
  const revision = await base.database
    .prepare(
      `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .first<number>("revision")
  if (revision === null) {
    throw new Error("revision missing")
  }
  type Change = Parameters<typeof client.changes.$post>[0]["json"]
  type Resource = Change["resources"][number]
  const assignment: Extract<Resource, { type: "assignment" }> = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "assignment",
    id: "0a8c2e5f-3b7d-4e19-8c6a-5d2f9b1e7a40",
    revision: 1,
    state: "active",
    effectiveFrom: "2030-01-01",
    effectiveTo: null,
    attributes: {
      employeeId,
      employmentId: employment.id,
      organizationUnitId: root.id,
      assignmentType: "PRIMARY",
      positionTitle: "Coordinator",
    },
  }
  const write = (
    resources: Resource[] = [assignment],
    expectedRevision = revision,
    key = "assignment-write",
    correction: Pick<Change, "corrections" | "evidenceReferences"> = {},
  ) =>
    client.changes.$post({
      header: {
        "idempotency-key": key,
        "if-match": String(expectedRevision),
        "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
      },
      json: { reason: "Confirm assignment", ...correction, resources },
    })
  const read = (date: string) =>
    new CompanyEmployeeDirectory({
      env: base.context.env,
      var: { ...base.context.var, now: () => new Date(`${date}T00:00:00Z`) },
    }).findById(employeeId)
  const persisted = () =>
    base.database
      .prepare(`SELECT
    (SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}') AS company_revision,
    (SELECT revision FROM company_organization_lifecycle_states WHERE id = 1) AS organization_revision,
    (SELECT count(*) FROM company_resource_revisions) AS resources,
    (SELECT count(*) FROM company_organization_assignment_period_versions) AS periods,
    (SELECT count(*) FROM company_assignment_period_bindings) AS bindings,
    (SELECT count(*) FROM company_command_receipts) AS receipts,
    (SELECT count(*) FROM company_personnel_actions) AS actions,
    (SELECT count(*) FROM company_employment_period_versions) AS employments,
    (SELECT count(*) FROM company_lifecycle_outbox_entries) AS outbox`)
      .first()
  /** 確定した要求の版。同じキーの再送は、前に確かめた版のまま送る。 */
  const confirmed = new Map<string, { employeeRevision: number; organizationRevision: number }>()
  const personnel = async (input: PersonnelActionInput, key: string, targetId = employeeId) => {
    const context = {
      ...base.context,
      env: base.context.env,
      var: { ...base.context.var, now: () => new Date("2030-06-01T00:00:00Z") },
    }
    const revisions =
      confirmed.get(key) ?? (await new ReadEmployeeLifecycle(context).loadRevisions(targetId))
    if (revisions instanceof Error) {
      throw revisions
    }
    const result = await createDirectPersonnelAction(context).execute({
      authorizationAssertions: [],
      session: {
        accountId: new AccountIdValue({ value: base.creator.accountId }).value,
        employeeId,
        hasPermission: (permission) => permission === "employee:lifecycle:apply",
      },
      employeeId: targetId,
      idempotencyKey: key,
      expectedEmployeeRevision: revisions.employeeRevision,
      expectedOrganizationRevision: revisions.organizationRevision,
      ...input,
    })
    if (!(result instanceof Error)) {
      confirmed.set(key, revisions)
    }
    return result
  }
  const assignEmployeeCode = async (targetId = employeeId, code = "EMPLOYEE-001") => {
    const head = await base.database
      .prepare(`SELECT revision, attributes_json, effective_from FROM company_resource_heads
      WHERE organization_id = '${CompanyOrganizationIdValue.DEFAULT}' AND resource_type = 'employee' AND resource_id = ?1`)
      .bind(targetId)
      .first<{ revision: number; attributes_json: string; effective_from: string }>()
    if (head === null) {
      throw new Error("employee resource missing")
    }
    const attributes = z.object({ personId: z.string() }).parse(JSON.parse(head.attributes_json))
    const revision = await base.database
      .prepare(
        `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<number>("revision")
    expect(
      Number(
        (
          await client.employees.$post({
            header: {
              "idempotency-key": `employee-code:${code}`,
              "if-match": String(revision),
              "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
            },
            json: {
              reason: "Confirm employee code",
              resources: [
                {
                  organizationId: CompanyOrganizationIdValue.DEFAULT,
                  type: "employee",
                  id: targetId,
                  revision: head.revision + 1,
                  state: "active",
                  effectiveFrom: head.effective_from,
                  effectiveTo: null,
                  attributes: { ...attributes, employeeCode: code },
                },
              ],
            },
          })
        ).status,
      ),
    ).toBe(201)
  }
  const companyRevision = async () => {
    const revision = await base.database
      .prepare(
        `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<number>("revision")
    if (revision === null) {
      throw new Error("company revision missing")
    }
    return revision
  }
  const publicAssignments = async (date: string) => {
    const snapshot = await new RevisionFixture({ database: base.database }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["assignment"],
      effectiveOn: CalendarDateValue.restore(date),
    })
    if (!snapshot.ok) {
      throw snapshot.cause
    }
    return snapshot.resources
  }
  /** 基準日の主務の役職を、正本・従業員の一覧・人員のsnapshotからそれぞれ読む。 */
  const positionTitles = async (date: string) => {
    const employee = await read(date)
    if (employee instanceof Error) {
      throw employee
    }
    const snapshot = await new ReadOrganizationWorkforceSnapshot(base.context).readAllSnapshot(
      CalendarDateValue.restore(date),
    )
    if (!snapshot.ok) {
      throw snapshot.cause
    }
    const periods =
      snapshot.members
        .find((member) => member.employee.id === employeeId)
        ?.schedule.assignments.filter(
          (period) => !period.isVoid && new HalfOpenPeriod(period).containsDate(date),
        ) ?? []
    return {
      published: (await publicAssignments(date)).map(
        (resource) => resource.readNullableText("positionTitle") ?? null,
      ),
      directory:
        employee?.primaryAssignment === null || employee?.primaryAssignment === undefined
          ? []
          : [employee.primaryAssignment.positionTitle],
      snapshot: periods.map((period) => period.positionTitle),
    }
  }
  const publicReporting = async (date: string) => {
    const snapshot = await new RevisionFixture({ database: base.database }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["reporting-relation"],
      effectiveOn: CalendarDateValue.restore(date),
    })
    if (!snapshot.ok) {
      throw snapshot.cause
    }
    return snapshot.resources
  }
  const initializeAssignment = async () => {
    expect(
      Number(
        (
          await write([
            {
              organizationId: CompanyOrganizationIdValue.DEFAULT,
              type: "organization-unit",
              id: "0190005f-0000-7000-8000-0e0100000008",
              revision: 1,
              state: "active",
              effectiveFrom: "2030-01-01",
              effectiveTo: null,
              attributes: {
                organizationUnitId: "0190005f-0000-7000-8000-3e026079e0b5",
                code: "TEAM",
                officialName: "Example Team",
                kind: "TEAM",
                parentOrganizationUnitId: root.id,
              },
            },
          ])
        ).status,
      ),
    ).toBe(201)
    await assignEmployeeCode()
    const source = {
      ...assignment,
      attributes: {
        ...assignment.attributes,
        organizationUnitId: "0190005f-0000-7000-8000-3e026079e0b5",
      },
    }
    expect(Number((await write([source], await companyRevision(), "public-start")).status)).toBe(
      201,
    )
    return source
  }
  return {
    ...base,
    writeRevision: base.write,
    setActor: (next: CompanyActorValue | undefined) => {
      actor = next
    },
    client,
    assignment,
    write,
    read,
    revision,
    root,
    persisted,
    personnel,
    assignEmployeeCode,
    companyRevision,
    publicAssignments,
    positionTitles,
    publicReporting,
    initializeAssignment,
  }
}
