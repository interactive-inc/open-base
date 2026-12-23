import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { ConflictError, NotFoundError, UnexpectedError } from "@open-base/core/lib/errors"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { startSystemApplication } from "@/api/http/application-requests/start-system-application"

export async function submitSystemApplication(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    applicantId: EmployeeId
    templateCode: string
    payload: unknown
    createdAt: Date
  }>,
): ReturnType<typeof startSystemApplication> {
  const definition = await new ReadSystemProcedure(c).execute({ key: input.templateCode })
  if (definition instanceof Error) {
    return new UnexpectedError("failed to find application template", { cause: definition })
  }
  if (definition === null) {
    return new NotFoundError("template not found", "template_not_found")
  }
  if (definition.completionOperationKey !== null) {
    return new ConflictError(
      "system template requires its dedicated request route",
      "system_template_requires_dedicated_route",
    )
  }
  const schema = parseJsonValue(definition.inputSchemaJson)
  const policy = parseSystemProcedurePolicy(definition.decisionPolicyJson)
  if (schema instanceof Error || policy instanceof Error) {
    return new UnexpectedError("invalid application template")
  }

  return startSystemApplication(c, {
    applicantId: input.applicantId,
    schema: schema.value,
    policy,
    procedureKey: definition.key,
    procedureRevision: definition.revision,
    payload: input.payload,
    createdAt: input.createdAt,
    seriesId: crypto.randomUUID(),
    version: 1,
    supersedesProposalId: null,
  })
}
