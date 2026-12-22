import type {
  ApplicationWorkflow,
  ApplicationWorkflowStep,
} from "@open-base/core/company/organization/lib/company-procedure-workflow"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

type WorkflowApplicant = {
  employeeId: EmployeeId
  employeeCode: string | null
  employmentStatus: string | null
  organizationUnitId: string | null
  organizationUnitCode: string | null
  organizationUnitName: string | null
  positionTitle: string | null
}

export class CompanyProcedureApplicableStepsService {
  /**
   * 適用条件を満たすワークフローステップを絞り込む。
   * 条件のないステップは常に適用。condition_mode が all なら全条件成立、それ以外は一つでも成立で適用
   */
  applicableWorkflowSteps(props: {
    workflow: ApplicationWorkflow
    payload: unknown
    applicant: WorkflowApplicant
  }): ReadonlyArray<ApplicationWorkflowStep> {
    return props.workflow.steps.filter((step) => {
      if (step.conditions.length === 0) {
        return true
      }

      const results = step.conditions.map((condition) => {
        const source = condition.source === "payload" ? props.payload : props.applicant
        const actual = this.readPath(source, condition.field)

        return this.compare(actual, condition.operator, condition.value)
      })

      return step.condition_mode === "all" ? results.every(Boolean) : results.some(Boolean)
    })
  }

  private readPath(value: unknown, path: string): unknown {
    let current = value

    for (const segment of path.split(".")) {
      if (typeof current !== "object" || current === null || Array.isArray(current)) {
        return undefined
      }

      const descriptor = Object.getOwnPropertyDescriptor(current, segment)

      if (descriptor === undefined || !("value" in descriptor)) {
        return undefined
      }

      current = descriptor.value
    }

    return current
  }

  private compare(
    actual: unknown,
    operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "exists",
    expected: unknown,
  ): boolean {
    if (operator === "exists") {
      return actual !== undefined && actual !== null
    }

    if (operator === "eq") {
      return actual === expected
    }

    if (operator === "neq") {
      return actual !== expected
    }

    if (operator === "in") {
      return Array.isArray(expected) && expected.includes(actual)
    }

    if (typeof actual !== "number" || typeof expected !== "number") {
      return false
    }

    if (operator === "gt") {
      return actual > expected
    }

    if (operator === "gte") {
      return actual >= expected
    }

    if (operator === "lt") {
      return actual < expected
    }

    return actual <= expected
  }
}
