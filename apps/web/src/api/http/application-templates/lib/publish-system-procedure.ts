import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
import type { CompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { PublishSystemProcedure } from "@open-base/core/system/workflow/application/workflow/publish-system-procedure"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { systemProcedureRepository } from "@/api/http/application-templates/lib/system-procedure-repository"

export async function publishSystemProcedure(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    code: string
    expectedRevision: number
    name: string
    category: string
    description: string | null
    schemaJson: unknown
    policy: CompanyProcedureDecisionPolicy
    completionOperationKey: string | null
  }>,
): Promise<ProcedureDefinitionEntity | Error> {
  if (["ringi_request", "expense_request"].includes(input.code)) {
    return new Error("App procedure requires its dedicated configuration route")
  }
  const session = c.var.session
  if (session === null) {
    return new Error("authenticated session is missing")
  }
  const accountId = await resolveActiveSystemAccountId(c, session.accountId)
  if (accountId instanceof Error) {
    return accountId
  }

  return new PublishSystemProcedure(c, {
    systemProcedureRepository: systemProcedureRepository(c),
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
