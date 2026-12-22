import { parseJsonValue } from "@/api/http/application-requests/lib/parse-json-value"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"

export function parseSystemApplicationBody(
  proposal: SystemProposalView,
): Readonly<{ value: unknown }> | Error {
  const parsed = parseJsonValue(proposal.bodyJson)
  if (parsed instanceof Error) {
    return new Error("invalid System proposal body", { cause: parsed })
  }

  return parsed
}
