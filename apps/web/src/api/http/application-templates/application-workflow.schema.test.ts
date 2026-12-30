import { zApplicationWorkflow } from "@/api/http/application-templates/application-workflow.schema"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { expect, test } from "vitest"

const step = {
  key: "review",
  name: "Review",
  approvers: [{ type: "direct_manager" }],
}
const authority = {
  organization_id: CompanyOrganizationIdValue.DEFAULT,
  responsibility_code: "REVIEW",
  scope: null,
}

test("入力時と保存時に、同じ承認条件の矛盾と全ての重複箇所を同じ順に返す", () => {
  const workflow = {
    version: 1,
    steps: [
      { ...step, approvers: [], approval_mode: "minimum" },
      { ...step, governance_authority: authority, approval_mode: "minimum" },
      step,
    ],
  }
  const expected = [
    [0, "approvers"],
    [0, "minimum_approvals"],
    [1, "governance_authority"],
    [1, "minimum_approvals"],
    [1, "key"],
    [2, "key"],
  ]
  const received = zApplicationWorkflow.safeParse(workflow)
  expect(received.error?.issues.map((issue) => issue.path)).toEqual(
    expected.map((path) => ["steps", ...path]),
  )
  const policy = CompanyProcedureDecisionValue.create({ approverRoles: [], workflow })
  if (!(policy instanceof Error)) {
    throw new Error("invalid policy accepted")
  }
  expect(policy.cause).toMatchObject({
    issues: expected.map((path) => ({ path: ["workflow", "steps", ...path] })),
  })
})

test("権限から決める候補に、通常または期限後の候補や必要人数を足せない", () => {
  const byAuthority = { ...step, approvers: [], governance_authority: authority }
  for (const invalid of [
    { approvers: step.approvers },
    { escalation_approvers: step.approvers },
    { approval_mode: "all" },
    { minimum_approvals: 1 },
  ]) {
    const workflow = { version: 1, steps: [{ ...byAuthority, ...invalid }] }
    expect(zApplicationWorkflow.safeParse(workflow).error?.issues).toMatchObject([
      { path: ["steps", 0, "governance_authority"] },
    ])
    expect(CompanyProcedureDecisionValue.create({ approverRoles: [], workflow })).toBeInstanceOf(
      Error,
    )
  }
  for (const valid of [byAuthority, { ...step, approval_mode: "minimum", minimum_approvals: 1 }]) {
    const workflow = { version: 1, steps: [valid] }
    expect(zApplicationWorkflow.safeParse(workflow).success).toBe(true)
    expect(
      CompanyProcedureDecisionValue.create({ approverRoles: [], workflow }),
    ).not.toBeInstanceOf(Error)
  }
})

test("未知の設定を入力では拒否し、保存済みの段からは既存の項目だけを復元する", () => {
  const workflow = {
    version: 1,
    steps: [{ ...step, unknown_setting: true, exclude_prior_deciders: true }],
  }
  expect(zApplicationWorkflow.safeParse(workflow).error?.issues).toMatchObject([
    { code: "unrecognized_keys", path: ["steps", 0] },
  ])
  const policy = CompanyProcedureDecisionValue.create({ approverRoles: [], workflow })
  if (policy instanceof Error) {
    throw policy
  }
  expect(policy.workflow?.steps[0]).toMatchObject({ exclude_prior_deciders: true })
  expect(policy.workflow?.steps[0]).not.toHaveProperty("unknown_setting")
  expect(
    CompanyProcedureDecisionValue.create({ approverRoles: [], workflow, workflowRevision: 0 }),
  ).toBeInstanceOf(Error)
  expect(
    CompanyProcedureDecisionValue.create({
      approverRoles: [],
      workflow: null,
      workflowRevision: 1,
    }),
  ).toBeInstanceOf(Error)
})
