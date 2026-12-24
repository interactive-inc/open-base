import { expect, test } from "vitest"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

/** 会社の責任を持つ一人が承認する、人事変更の申請の手続きを公開する。 */
async function setup() {
  const { call, db, fixture } = await employedApiFixture(
    "/",
    "health",
    ["employee:lifecycle:request", "employee:lifecycle:read:all"],
    0,
  )
  await prepareReview(fixture, call, "health_review")
  const assignment = fixture.resources.find(
    (resource) => resource.type === "responsibility-assignment",
  )!
  await fixture.write([
    {
      ...assignment,
      revision: 2,
      attributes: {
        ...assignment.attributes,
        holderType: "employee",
        holderId: fixture.people[2]!.employeeId,
        authorityScopeId: null,
      },
    },
  ])
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        {
          ...fixture.step,
          governance_authority: {
            organization_id: CompanyOrganizationIdValue.DEFAULT,
            responsibility_code: "APPROVE",
            scope: null,
          },
        },
      ],
    },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const definition = ProcedureDefinitionEntity.create({
    key: "personnel_action_request",
    revision: 1,
    title: "Personnel request",
    category: "company",
    description: null,
    inputSchema: { fields: [] },
    decisionPolicy: { ...policy },
    completionOperationKey: "company.personnel-action.apply",
    createdByAccountId: fixture.creator.accountId,
    createdAt: fixture.at,
  })
  if (definition instanceof Error) {
    throw definition
  }
  expect(await new SystemProcedureRepository(fixture.context).publish(definition)).toBe(true)
  const request = {
    action: { kind: "leave_started", employeeCode: "R2", eventOn: assignment.effectiveFrom },
    base_company_revision: await db
      .prepare("SELECT revision FROM company_organizations")
      .first<number>("revision"),
    base_employee_revision: 1,
    base_organization_revision: null,
  }
  return { call, db, fixture, request }
}

test("人事変更を申請し、承認すると発令まで進む", async () => {
  const f = await setup()

  const submitted = await f.call("company/personnel-action-requests", f.request)

  expect(submitted.status).toBe(201)
  const { application_id: number } = z
    .object({ application_id: z.number() })
    .parse(await submitted.json())
  const as = (path: string, body?: unknown) =>
    f.call(path, body, undefined, undefined, undefined, f.fixture.people[2]!)
  const detail = z
    .object({ decision_target: z.unknown() })
    .parse(await (await as(`company/application-requests/${number}`)).json())
  const approved = await as(`company/application-requests/${number}/approve`, {
    ...detail,
    comment: "Reviewed",
  })
  expect(approved.status).toBe(200)
  expect(await f.db.prepare("SELECT status FROM system_cases").first("status")).toBe("executed")
  expect(
    await f.db
      .prepare("SELECT applied_action_id FROM company_personnel_action_requests")
      .first("applied_action_id"),
  ).toEqual(expect.any(String))
})

test("同じ冪等キーの人事変更の申請は、保存済みの申請を返す", async () => {
  const f = await setup()
  const key = crypto.randomUUID()

  const first = await f.call("company/personnel-action-requests", f.request, key)
  const again = await f.call("company/personnel-action-requests", f.request, key)

  expect([first.status, again.status]).toEqual([201, 200])
  expect(await again.json()).toMatchObject({ id: key, replayed: true })
  expect(await f.db.prepare("SELECT count(*) AS n FROM system_cases").first("n")).toBe(1)
})
