import {
  type ApplicationWorkflow,
  zApplicationWorkflow,
} from "@open-base/core/company/organization/lib/company-procedure-workflow"
import { z } from "zod"

export type CompanyProcedureDecisionPolicy = Readonly<{
  schemaVersion: 1
  qualificationContext: "company"
  approverRoles: ReadonlyArray<string>
  workflow: ApplicationWorkflow | null
  workflowRevision: number
}>

type Props = CompanyProcedureDecisionPolicy

export class CompanyProcedureDecisionValue {
  readonly schemaVersion: Props["schemaVersion"]
  readonly qualificationContext: Props["qualificationContext"]
  readonly approverRoles: Props["approverRoles"]
  readonly workflow: Props["workflow"]
  readonly workflowRevision: Props["workflowRevision"]

  private constructor(props: Props) {
    this.schemaVersion = props.schemaVersion
    this.qualificationContext = props.qualificationContext
    this.approverRoles = Object.freeze([...props.approverRoles])
    this.workflow = props.workflow
    this.workflowRevision = props.workflowRevision
    Object.freeze(this)
  }

  private static readonly policySchema = z
    .object({
      schemaVersion: z.literal(1),
      qualificationContext: z.literal("company"),
      approverRoles: z.array(z.string().min(1).max(100)).max(20),
      workflow: zApplicationWorkflow.nullable(),
      workflowRevision: z.number().int().nonnegative(),
    })
    .strict()
    .superRefine((policy, context) => {
      if ((policy.workflow === null) !== (policy.workflowRevision === 0)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["workflowRevision"],
          message: "workflow and workflowRevision must advance together",
        })
      }
    })

  static create(
    input: Readonly<{
      approverRoles: ReadonlyArray<string>
      workflow: ApplicationWorkflow | null
      workflowRevision?: number
    }>,
  ): CompanyProcedureDecisionPolicy | Error {
    const parsed = CompanyProcedureDecisionValue.policySchema.safeParse({
      schemaVersion: 1,
      qualificationContext: "company",
      approverRoles: [...input.approverRoles],
      workflow: input.workflow,
      workflowRevision: input.workflowRevision ?? (input.workflow === null ? 0 : 1),
    })

    return parsed.success
      ? new CompanyProcedureDecisionValue(parsed.data)
      : new Error("invalid Company procedure policy", {
          cause: parsed.error,
        })
  }

  static parse(input: unknown): CompanyProcedureDecisionPolicy | Error {
    const current = CompanyProcedureDecisionValue.policySchema.safeParse(input)

    return current.success
      ? new CompanyProcedureDecisionValue(current.data)
      : new Error("invalid Company procedure policy", { cause: current.error })
  }
}
