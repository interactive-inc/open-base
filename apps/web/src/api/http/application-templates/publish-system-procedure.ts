import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import type { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { PublishSystemProcedure } from "@open-base/core/system/workflow/application/publish-system-procedure"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import { ProcedureInputSchemaValue } from "@open-base/core/system/workflow/domain/values/procedure-input-schema.value"
import { UnprocessableError } from "@open-base/core/lib/errors"

export async function publishSystemProcedure(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    code: string
    expectedRevision: number
    name: string
    category: string
    description: string | null
    schemaJson: unknown
    policy: CompanyProcedureDecisionValue
    completionOperationKey: string | null
  }>,
): Promise<ProcedureDefinitionEntity | Error> {
  if (["ringi_request", "expense_request"].includes(input.code)) {
    return new Error("App procedure requires its dedicated configuration route")
  }
  const form = ProcedureInputSchemaValue.create(input.schemaJson)
  const unknownField = input.policy.fieldsOutside(
    form instanceof Error ? [] : form.fields.map((field) => field.id),
  )[0]
  // 後の操作がある手続きの本文は、様式ではなく、申請を作る業務が決める。
  if (input.completionOperationKey === null && unknownField !== undefined) {
    return new UnprocessableError(
      `workflow condition field is not in the form: ${unknownField}`,
      "workflow_condition_field_unknown",
    )
  }
  const session = c.var.session
  if (session === null) {
    return new Error("authenticated session is missing")
  }
  const accountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (accountId instanceof Error) {
    return accountId
  }

  return new PublishSystemProcedure(c, {
    systemProcedureRepository: new SystemProcedureRepository(c),
  }).execute({
    key: input.code,
    expectedRevision: input.expectedRevision,
    title: input.name,
    category: input.category,
    description: input.description,
    inputSchema: input.schemaJson,
    decisionPolicy: { ...input.policy },
    completionOperationKey: input.completionOperationKey,
    createdByAccountId: accountId,
    createdAt: new Date(c.env.NOW ?? Date.now()),
  })
}
