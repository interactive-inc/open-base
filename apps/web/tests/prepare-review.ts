import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { expect } from "vitest"
import type { employedApiFixture } from "@tests/employed-api"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { approvalFields } from "@tests/approval-fields"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

export async function prepareReview(
  fixture: Awaited<ReturnType<typeof employedApiFixture>>["fixture"],
  call: Awaited<ReturnType<typeof employedApiFixture>>["call"],
  key:
    | "quotation_review"
    | "attendance_review"
    | "contract_review"
    | "purchase_review"
    | "credit_limit_review"
    | "recruitment_erasure"
    | "offer_review"
    | "journal_review"
    | "invoice_review"
    | "expense_review"
    | "payment_request_review"
    | "budget_review"
    | "fixed_asset_review"
    | "regulation_review"
    | "privacy_review"
    | "whistleblowing_review"
    | "health_review"
    | "health_erasure"
    | "privacy_erasure",
) {
  const employees = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employee"],
    ids: fixture.people.map((person) => person.employeeId),
  })
  if (!employees.ok) {
    throw employees.cause
  }
  await fixture.write(
    employees.resources.map((employee) => ({
      organizationId: employee.organizationId,
      type: employee.type,
      id: employee.id,
      state: employee.state,
      effectiveFrom: employee.effectiveFrom,
      effectiveTo: employee.effectiveTo,
      revision: employee.revision + 1,
      attributes: {
        ...employee.attributes,
        employeeCode: `R${fixture.people.findIndex((person) => person.employeeId === employee.id) + 1}`,
      },
    })),
  )
  const { governance_authority: _authority, ...defaults } = fixture.step
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        {
          ...defaults,
          key: "review",
          name: "Review",
          rejection_behavior: "return",
          approvers: [
            { type: "employee", employee_code: "R2" },
            { type: "employee", employee_code: "R3" },
          ],
          approval_mode: "all",
        },
      ],
    },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const definition = ProcedureDefinitionEntity.create({
    key,
    revision: 1,
    title: key,
    category: "review",
    description: null,
    inputSchema: {
      fields:
        key === "attendance_review"
          ? [{ id: "attendance_record", type: "text", required: true }]
          : approvalFields[key].map((id) => ({
              id,
              type: id.endsWith("_revision") || id.endsWith("_minor") ? "number" : "text",
              required: true,
            })),
    },
    decisionPolicy: {
      schemaVersion: policy.schemaVersion,
      qualificationContext: policy.qualificationContext,
      approverRoles: policy.approverRoles,
      workflow: policy.workflow,
      workflowRevision: policy.workflowRevision,
    },
    completionOperationKey: key === "privacy_erasure" ? "system.attachment.erase" : null,
    createdByAccountId: fixture.creator.accountId,
    createdAt: fixture.at,
  })
  if (definition instanceof Error) {
    throw definition
  }
  expect(await new SystemProcedureRepository(fixture.context).publish(definition)).toBe(true)
  const applications = "company/application-requests"
  const submit = async (body: Record<string, unknown>) => {
    const response = await call(applications, { template_code: definition.key, payload: body })
    if (response.status !== 201) {
      throw new Error("submission failed " + response.status + " " + (await response.text()))
    }
    const item: { id: number; decision_target: unknown } = await response.json()
    return item
  }
  const approve = async (item: Awaited<ReturnType<typeof submit>>, index: number) => {
    const response = await call(
      applications + "/" + item.id + "/approve",
      { decision_target: item.decision_target, comment: "Reviewed" },
      undefined,
      undefined,
      undefined,
      fixture.people[index]!,
    )
    if (response.status !== 200) {
      throw new Error("decision failed " + response.status + " " + (await response.text()))
    }
  }
  return { applications, submit, approve }
}
