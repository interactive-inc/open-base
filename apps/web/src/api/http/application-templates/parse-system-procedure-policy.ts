import type { CompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"

/** Systemが保存した手続きの判断方針を、Companyの判断方針として読む。 */
export function parseSystemProcedurePolicy(
  decisionPolicyJson: string,
): CompanyProcedureDecisionPolicy | Error {
  try {
    return CompanyProcedureDecisionValue.parse(JSON.parse(decisionPolicyJson))
  } catch (cause) {
    return new Error("invalid System procedure decision policy", { cause })
  }
}
