import type { CompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"

export function parseSystemProcedurePolicy(
  definition: ProcedureDefinitionEntity,
): CompanyProcedureDecisionPolicy | Error {
  try {
    return CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))
  } catch (cause) {
    return new Error("invalid System procedure decision policy", { cause })
  }
}
