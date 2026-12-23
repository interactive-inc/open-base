import type { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { UnprocessableEntityError } from "@/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** Company authorityとして解決できるworkflow selectorだけを許可する。 */
export async function validateApplicationWorkflowReferences(
  context: Context,
  workflow: NonNullable<CompanyProcedureDecisionValue["workflow"]>,
): Promise<void> {
  const directory = new CompanyEmployeeDirectory(context)

  for (const step of workflow.steps) {
    for (const selector of [...step.approvers, ...step.escalation_approvers]) {
      if (selector.type === "responsibility") {
        throw new UnprocessableEntityError(
          "Legacy responsibility selectors cannot be published; use governance_authority",
        )
      }
      // 承認者の従業員 code は、会社営業日の従業員名簿で解決できるものだけを許可する。
      const employee =
        selector.type === "employee" ? await directory.findByCode(selector.employee_code) : null
      if (employee instanceof Error) {
        throw employee
      }
      if (selector.type === "employee" && employee === null) {
        throw new UnprocessableEntityError(
          `unknown employee in workflow: ${selector.employee_code}`,
        )
      }
    }
  }
}
