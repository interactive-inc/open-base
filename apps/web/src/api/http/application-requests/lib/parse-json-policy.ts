import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { parseJsonValue } from "@/api/http/application-requests/lib/parse-json-value"

export function parseJsonPolicy(value: string) {
  const parsed = parseJsonValue(value)
  return parsed instanceof Error ? parsed : CompanyProcedureDecisionValue.parse(parsed.value)
}
