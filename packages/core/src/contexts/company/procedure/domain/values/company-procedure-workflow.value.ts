import type { z } from "zod"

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
