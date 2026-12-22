import { parseJsonValue } from "@/api/http/application-requests/lib/parse-json-value"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"

export function parseSystemProcedureInputSchema(
  definition: ProcedureDefinitionEntity,
): Readonly<{ value: unknown }> | Error {
  const parsed = parseJsonValue(definition.inputSchemaJson)
  if (parsed instanceof Error) {
    return new Error("invalid System procedure input schema", { cause: parsed })
  }

  return parsed
}
