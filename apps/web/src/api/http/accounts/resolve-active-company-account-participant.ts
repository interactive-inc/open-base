import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import type { CompanyAccountParticipant } from "@/api/http/accounts/company-account-participant"
import type { Context } from "@open-base/core/lib/database/execution-context"

export async function resolveActiveCompanyAccountParticipant(
  c: Context,
  accountId: AccountIdValue["value"],
): Promise<CompanyAccountParticipant | null | Error> {
  const participants = await resolveCompanyAccountParticipants(c, [accountId])
  if (participants instanceof Error) {
    return participants
  }
  const participant = participants.at(0) ?? null
  return participant !== null &&
    (participant.status === "ACTIVE" || participant.status === "ON_LEAVE")
    ? participant
    : null
}
