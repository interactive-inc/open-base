import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const code = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/)

const responsibilityType = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Z][A-Z0-9_]*$/)

const zWorkflowApproverSelector = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("employee"), employee_code: code }),
  z.strictObject({ type: z.literal("direct_manager") }),
  z.strictObject({ type: z.literal("department_manager") }),
  z.strictObject({ type: z.literal("target_department_manager") }),
  z.strictObject({
    type: z.literal("responsibility"),
    responsibility_type: responsibilityType,
    organization_unit_code: code.nullable().default(null),
  }),
  z.strictObject({ type: z.literal("management_chain") }),
])

const zGovernanceAuthority = z.strictObject({
  organization_id: z.literal(CompanyOrganizationIdValue.DEFAULT),
  responsibility_code: z.string().trim().min(1).max(255),
  scope: z
    .discriminatedUnion("scope_type", [
      z.strictObject({
        scope_type: z.enum(["organization-unit", "legal-entity", "site", "workplace"]),
        scope_id: z.string().regex(/^\S{1,255}$/),
      }),
      z.strictObject({
        scope_type: z.literal("region"),
        region_code: z.string().trim().min(1).max(255),
      }),
      z.strictObject({
        scope_type: z.literal("amount"),
        currency_code: z.string().regex(/^[A-Z]{3}$/),
        amount_field: z.string().min(1).max(200),
      }),
    ])
    .nullable(),
})

const zWorkflowCondition = z.strictObject({
  source: z.enum(["payload", "applicant"]),
  field: z.string().min(1).max(200),
  operator: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in", "exists"]),
  value: z.unknown().optional(),
})

/** 知らない項目は断る。つづりの違う設定を黙って捨てると、承認が思ったより緩くなる。 */
const zApplicationWorkflowStep = z
  .strictObject({
    key: code,
    name: z.string().min(1).max(200),
    approvers: z.array(zWorkflowApproverSelector).max(20),
    governance_authority: zGovernanceAuthority.optional(),
    approval_mode: z.enum(["any", "all", "minimum"]).default("any"),
    minimum_approvals: z.number().int().min(1).max(100).optional(),
    condition_mode: z.enum(["all", "any"]).default("all"),
    conditions: z.array(zWorkflowCondition).max(20).default([]),
    due_days: z.number().int().min(0).max(365).nullable().default(null),
    escalation_approvers: z.array(zWorkflowApproverSelector).max(20).default([]),
    rejection_behavior: z.enum(["reject", "return"]).default("reject"),
    allow_delegation: z.boolean().default(true),
    /** 前の段階で判断した人と、その人に判断を委ねた人を、この段階の判断から外す。 */
    exclude_prior_deciders: z.boolean().default(false),
  })
  .superRefine((step, ctx) => {
    if (step.governance_authority !== undefined) {
      if (
        step.approvers.length !== 0 ||
        step.escalation_approvers.length !== 0 ||
        step.approval_mode !== "any" ||
        step.minimum_approvals !== undefined
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["governance_authority"],
          message: "governance authority defines its own candidates and quorum",
        })
      }
    } else if (step.approvers.length === 0) {
      ctx.addIssue({ code: "custom", path: ["approvers"], message: "approvers are required" })
    }
    if (step.approval_mode === "minimum" && step.minimum_approvals === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minimum_approvals"],
        message: "minimum_approvals is required for minimum mode",
      })
    }
  })

/** 申請と評価の承認経路を受け取る入口の形。保存の検査はCompanyの判断方針が別に行う。 */
export const zApplicationWorkflow = z
  .object({
    version: z.literal(1),
    steps: z.array(zApplicationWorkflowStep).min(1).max(20),
  })
  .superRefine((workflow, ctx) => {
    const seen = new Set<string>()

    for (const entry of workflow.steps.entries()) {
      if (seen.has(entry[1].key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps", entry[0], "key"],
          message: "step key must be unique",
        })
      }

      seen.add(entry[1].key)
    }
  })
