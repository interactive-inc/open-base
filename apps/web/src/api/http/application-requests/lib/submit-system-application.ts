import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import {
  ApplicationError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { loadSystemProcedure } from "@/api/http/application-templates/lib/load-system-procedure"
import { parseSystemProcedureInputSchema } from "@/api/http/application-templates/lib/parse-system-procedure-input-schema"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/lib/parse-system-procedure-policy"
import {
  type SystemApplicationResult,
  startSystemApplication,
} from "@/api/http/application-requests/lib/start-system-application"

export async function submitSystemApplication(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    applicantId: EmployeeId
    templateCode: string
    payload: unknown
    createdAt: Date
  }>,
): Promise<SystemApplicationResult | ApplicationError> {
  const definition = await loadSystemProcedure(c, input.templateCode)
  if (definition instanceof Error) {
    return new UnexpectedError("failed to find application template", { cause: definition })
  }
  if (definition === null) {
    return new NotFoundError("template not found", "template_not_found")
  }
  if (definition.completionOperationKey !== null) {
    return new UnprocessableError(
      "system template requires its dedicated request route",
      "system_template_requires_dedicated_route",
    )
  }
  const schema = parseSystemProcedureInputSchema(definition)
  const policy = parseSystemProcedurePolicy(definition)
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
