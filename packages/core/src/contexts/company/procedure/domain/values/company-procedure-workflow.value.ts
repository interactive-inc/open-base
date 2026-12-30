import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import type { z } from "zod"

type Selector =
  | Readonly<{ type: "employee"; employee_code: string }>
  | Readonly<{
      type: "responsibility"
      responsibility_type: string
      organization_unit_code: string | null
    }>
  | Readonly<{
      type:
        | "direct_manager"
        | "department_manager"
        | "target_department_manager"
        | "management_chain"
    }>

type Props = Readonly<{ steps: readonly Readonly<{ key: string }>[] }>

/** 承認の経路。段を指す鍵は経路内で一意とし、経路がある間だけ正の版を持つ。 */
export class CompanyProcedureWorkflowValue {
  readonly duplicateKeyIndexes: readonly number[]

  constructor(props: Props) {
    const duplicates: number[] = []
    const seen = new Set<string>()

    for (const entry of props.steps.entries()) {
      if (seen.has(entry[1].key)) {
        duplicates.push(entry[0])
      }

      seen.add(entry[1].key)
    }

    this.duplicateKeyIndexes = Object.freeze(duplicates)
    Object.freeze(this)
  }

  /** 段に記録した承認者の指定を、組織から候補を選ぶ条件に写す。 */
  static criterionFor(this: void, selector: Selector): ProcedureAuthorityCriterion {
    if (selector.type === "employee") {
      return { kind: "employee", employeeCode: selector.employee_code }
    }

    if (selector.type === "responsibility") {
      return {
        kind: "responsibility",
        responsibilityType: selector.responsibility_type,
        organizationUnitCode: selector.organization_unit_code,
      }
    }

    return { kind: selector.type }
  }

  static checkKeys(this: void, workflow: Props, ctx: Pick<z.RefinementCtx, "addIssue">): void {
    for (const index of new CompanyProcedureWorkflowValue(workflow).duplicateKeyIndexes) {
      ctx.addIssue({
        code: "custom",
        path: ["steps", index, "key"],
        message: "step key must be unique",
      })
    }
  }

  /** 版の型と範囲を確かめた上で、経路の有無との組み合わせを検査する。 */
  static matchesRevision(workflow: unknown, revision: number): boolean {
    return (workflow === null) === (revision === 0)
  }

  static checkRevision(
    this: void,
    policy: Readonly<{ workflow: unknown; workflowRevision: number }>,
    context: Pick<z.RefinementCtx, "addIssue">,
  ): void {
    if (!CompanyProcedureWorkflowValue.matchesRevision(policy.workflow, policy.workflowRevision)) {
      context.addIssue({
        code: "custom",
        path: ["workflowRevision"],
        message: "workflow and workflowRevision must advance together",
      })
    }
  }
}
