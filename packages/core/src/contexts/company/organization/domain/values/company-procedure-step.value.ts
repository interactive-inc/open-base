import type { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"

/** 判断方針のうち、いま判断を求めている一段階。 */
export type CompanyProcedureStep = NonNullable<
  CompanyProcedureDecisionValue["workflow"]
>["steps"][number]
