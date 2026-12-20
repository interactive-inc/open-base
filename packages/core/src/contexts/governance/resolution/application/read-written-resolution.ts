import { writtenResolutionState } from "@open-base/core/governance/resolution/domain/values/written-resolution-state.value"
import type { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"

type Context = Readonly<{
  proposals: Pick<WrittenResolutionRepository, "list">
  consents: Pick<WrittenConsentRepository, "readFor">
}>

/**
 * 一つの提案のすべての版と意思表示を読み、決議になったか、同意を待っている対象者、異議を述べた監査役を示す。決議になった
 * 提案には、最後の同意が届いた日時、決議の日、同意の書面を備え置く最後の日を示す。記録が無ければ null。読んだ識別子と版を
 * 監査に残す。
 */
export async function readWrittenResolution(
  c: Context,
  id: string,
  dateOf: (instant: string) => string,
) {
  const revisions = await c.proposals.list({ id, history: true, offset: 0, limit: 100 })
  const proposal = revisions[0]
  if (!proposal) return null
  const consents = await c.consents.readFor(id, true)
  return {
    proposal,
    revisions,
    consents,
    state: writtenResolutionState(
      proposal,
      consents.filter((consent) => consent.proposal_revision === proposal.revision),
      dateOf,
    ),
  }
}
