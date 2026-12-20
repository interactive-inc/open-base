import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import { expect } from "vitest"
import type { employedApiFixture } from "@tests/employed-api"
import { createCompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/policies/company-procedure-decision.policy"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

export async function prepareReview(
  fixture: Awaited<ReturnType<typeof employedApiFixture>>["fixture"],
  call: Awaited<ReturnType<typeof employedApiFixture>>["call"],
  key:
    | "quotation_review"
    | "attendance_review"
    | "purchase_review"
    | "offer_review"
    | "journal_review"
    | "invoice_review"
    | "expense_review"
    | "budget_review"
    | "fixed_asset_review"
    | "regulation_review",
) {
  const employees = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    types: ["employee"],
    ids: fixture.people.map((person) => person.employeeId),
  })
  if (!employees.ok) throw employees.cause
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
  const policy = createCompanyProcedureDecisionPolicy({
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
  if (policy instanceof Error) throw policy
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
          : (key === "offer_review"
              ? ["application_id", "application_revision", "offer_terms"]
              : key === "journal_review"
                ? [
                    "journal_action",
                    "journal_record_id",
                    "journal_record_revision",
                    "journal_terms",
                  ]
                : key === "invoice_review"
                  ? [
                      "invoice_action",
                      "invoice_record_id",
                      "invoice_record_revision",
                      "invoice_terms",
                    ]
                  : key === "budget_review"
                    ? [
                        "budget_action",
                        "budget_record_id",
                        "budget_record_revision",
                        "budget_terms",
                      ]
                    : key === "fixed_asset_review"
                      ? [
                          "fixed_asset_action",
                          "fixed_asset_record_id",
                          "fixed_asset_record_revision",
                          "fixed_asset_terms",
                        ]
                      : key === "regulation_review"
                        ? [
                            "regulation_action",
                            "regulation_record_id",
                            "regulation_record_revision",
                            "regulation_terms",
                          ]
                        : key === "expense_review"
                          ? [
                              "expense_action",
                              "expense_record_id",
                              "expense_record_revision",
                              "expense_terms",
                            ]
                          : key === "purchase_review"
                            ? [
                                "purchase_id",
                                "purchase_revision",
                                "purchase_terms",
                                "total_minor",
                                "currency",
                              ]
                            : [
                                "quotation_id",
                                "quotation_revision",
                                "quotation_terms",
                                "total_minor",
                                "currency",
                              ]
            ).map((id) => ({
              id,
              type: [
                "quotation_revision",
                "purchase_revision",
                "application_revision",
                "journal_record_revision",
                "invoice_record_revision",
                "expense_record_revision",
                "budget_record_revision",
                "fixed_asset_record_revision",
                "regulation_record_revision",
                "total_minor",
              ].includes(id)
                ? "number"
                : "text",
              required: true,
            })),
    },
    decisionPolicy: policy,
    completionOperationKey: null,
    createdByAccountId: fixture.creator.accountId,
    createdAt: fixture.at,
  })
  if (definition instanceof Error) throw definition
  expect(await new SystemProcedureRepository(fixture.context).publish(definition, 0)).toBe(true)
  const applications = "company/application-requests"
  const submit = async (body: Record<string, unknown>) => {
    const response = await call(applications, { template_code: definition.key, payload: body })
    if (response.status !== 201)
      throw new Error("submission failed " + response.status + " " + (await response.text()))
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
    if (response.status !== 200)
      throw new Error("decision failed " + response.status + " " + (await response.text()))
  }
  return { applications, submit, approve }
}
