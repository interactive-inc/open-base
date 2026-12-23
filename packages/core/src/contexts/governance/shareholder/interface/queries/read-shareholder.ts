import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { ShareholderHoldingsValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-holdings.value"

type Props = Readonly<{ id: string; personal: boolean }>

/**
 * 一つの記載のすべての版、結び付けの版、今の持株を読む。個人の株主の記載と結び付けは権限のある人にだけ返し、権限が
 * 無ければ識別子と版と持株だけを返す。記録が無ければ null。読んだ識別子と版を監査に残す。
 */
export class ReadShareholder {
  private readonly shareholdersRepository
  private readonly linksRepository
  private readonly movementsRepository

  constructor(c: Context) {
    this.shareholdersRepository = new ShareholderRepository(c)
    this.linksRepository = new ShareholderLinkRepository(c)
    this.movementsRepository = new ShareholderMovementRepository(c)
    Object.freeze(this)
  }

  async execute(props: Props) {
    const revisions = await this.shareholdersRepository.list(
      { id: props.id, history: true, offset: 0, limit: 100 },
      props.personal,
    )

    const latest = revisions[0]

    if (!latest) {
      return null
    }

    const links = latest.withheld ? null : await this.linksRepository.history(props.id)

    const movements = await this.movementsRepository.readAll()

    const holdings = new ShareholderHoldingsValue({
      movements: movements.map((movement) => movement.version),
      until: null,
    })
      .list()
      .filter((holding) => holding.shareholder_id === props.id)
      .map((holding) => omitKeys(holding, ["shareholder_id"]))

    return { shareholder: latest, revisions, links, holdings }
  }
}
