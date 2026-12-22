import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"
import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
import type { CompanyProcedureDecisionPolicy } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { parseJsonValue } from "@/api/http/application-requests/lib/parse-json-value"
import { PublishSystemProcedure } from "@open-base/core/system/workflow/application/workflow/publish-system-procedure"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/cases/procedure-key"

export function systemProcedureRepository(c: Context) {
  return new SystemProcedureRepository(c)
}

export async function loadSystemProcedure(
  c: Context,
  code: string,
): Promise<ProcedureDefinitionEntity | null | Error> {
  const key = procedureKeySchema.safeParse(code)
  if (!key.success) return null

  return systemProcedureRepository(c).find(key.data)
}

export function parseSystemProcedurePolicy(
  definition: ProcedureDefinitionEntity,
): CompanyProcedureDecisionPolicy | Error {
  try {
    return CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))
  } catch (cause) {
    return new Error("invalid System procedure decision policy", { cause })
  }
}

export function parseSystemProcedureInputSchema(
  definition: ProcedureDefinitionEntity,
): Readonly<{ value: unknown }> | Error {
  const parsed = parseJsonValue(definition.inputSchemaJson)
  if (parsed instanceof Error) {
    return new Error("invalid System procedure input schema", { cause: parsed })
  }

  return parsed
}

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
): Promise<ProcedureDefinitionEntity | "revision_conflict" | Error> {
  if (["ringi_request", "expense_request"].includes(input.code))
    return new Error("App procedure requires its dedicated configuration route")
  const session = c.var.session
  if (session === null) return new Error("authenticated session is missing")
  const accountId = await resolveActiveSystemAccountId(c, session.accountId)
  if (accountId instanceof Error) return accountId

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
