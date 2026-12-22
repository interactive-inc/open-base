import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { writtenResolutionStateRules } from "@open-base/core/governance/resolution/lib/written-resolution-state-rules"

type Props = Readonly<{ id: string; dateOf: (instant: string) => string }>

/**
 * 一つの提案のすべての版と意思表示を読み、決議になったか、同意を待っている対象者、異議を述べた監査役を示す。決議になった
 * 提案には、最後の同意が届いた日時、決議の日、同意の書面を備え置く最後の日を示す。記録が無ければ null。読んだ識別子と版を
 * 監査に残す。
 */
export class ReadWrittenResolution {
  private readonly proposalsRepository
  private readonly consentsRepository

  constructor(c: Context) {
    this.proposalsRepository = new WrittenResolutionRepository(c)
    this.consentsRepository = new WrittenConsentRepository(c)
    Object.freeze(this)
  }

  async execute(props: Props) {
    const revisions = await this.proposalsRepository.list({
      id: props.id,
      history: true,
      offset: 0,
      limit: 100,
    })

    const proposal = revisions[0]

    if (!proposal) {
      return null
    }

    const consents = await this.consentsRepository.readFor(props.id, true)

    return {
      proposal,
      revisions,
      consents,
      state: writtenResolutionStateRules.writtenResolutionState(
        proposal,
        consents.filter((consent) => consent.proposal_revision === proposal.revision),
        props.dateOf,
      ),
    }
  }
}
