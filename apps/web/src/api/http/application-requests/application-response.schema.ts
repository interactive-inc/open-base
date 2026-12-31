import { z } from "zod"

/** 申請への承認/却下アクション 1 件。GET /application-requests/:applicationRequest の approvals[] に並ぶ。 */
const zAppApplicationApproval = z.object({
  id: z.number(),
  approver_name: z.string(),
  action: z.enum(["approve", "reject"]),
  comment: z.string().nullable(),
  created_at: z.string(),
})

const zAppApplicationWorkflowApproval = z.object({
  id: z.number(),
  step_key: z.string(),
  round: z.number(),
  approver_name: z.string(),
  represented_approver_name: z.string(),
  action: z.enum(["approve", "reject", "return"]),
  comment: z.string().nullable(),
  created_at: z.string(),
})

const zAppApplicationWorkflowProgress = z.object({
  current_step_key: z.string(),
  current_round: z.number(),
  started_at: z.string(),
  due_at: z.string().nullable(),
  returned: z.boolean(),
  steps: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      rejection_behavior: z.enum(["reject", "return"]),
      status: z.enum(["waiting", "pending", "approved", "rejected", "returned", "cancelled"]),
    }),
  ),
  approvals: z.array(zAppApplicationWorkflowApproval),
})

/** 申請 1 件（詳細・作成のレスポンス）。GET /application-requests/:applicationRequest と POST /application-requests で使う。 */
export const zAppApplication = z.object({
  id: z.number(),
  decision_target: z.object({
    proposal_version: z.number().int().positive(),
    proposal_digest: z.string().regex(/^[a-f0-9]{64}$/),
    task_key: z.string().min(1).max(100),
    task_round: z.number().int().positive(),
  }),
  can_decide: z.boolean(),
  template_code: z.string(),
  template_name: z.string(),
  applicant_name: z.string(),
  subject: z
    .object({
      type: z.enum(["employee", "prospective_employee"]),
      employee_code: z.string(),
      employee_name: z.string(),
    })
    .nullable()
    .default(null),
  target_department: z.object({ code: z.string(), name: z.string() }).nullable().default(null),
  /** 取り下げた申請は、版を指定して前の版を読むときだけ返る。 */
  status: z.enum(["pending", "approved", "rejected", "withdrawn"]),
  current_step: z.string().nullable(),
  payload: z.unknown(),
  evidence: z
    .array(z.object({ attachment_id: z.string(), file_name: z.string(), content_type: z.string() }))
    .nullable()
    .default(null),
  created_at: z.string(),
  /** 承認/却下の履歴。古い順。POST /application-requests の直後は空配列で返す。 */
  approvals: z.array(zAppApplicationApproval).default([]),
  /** テンプレートのロール名。Companyの判断資格を置き換えない。 */
  approver_roles: z.array(z.string()).default([]),
  workflow: zAppApplicationWorkflowProgress.nullable().default(null),
})
