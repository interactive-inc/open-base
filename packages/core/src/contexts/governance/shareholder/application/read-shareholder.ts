import {
  holdingsOn,
  listHoldings,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-register.value"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

type Context = Readonly<{
  shareholders: Pick<ShareholderRepository, "list">
  links: Pick<ShareholderLinkRepository, "history">
  movements: Pick<ShareholderMovementRepository, "readAll">
}>

/**
 * 一つの記載のすべての版、結び付けの版、今の持株を読む。個人の株主の記載と結び付けは権限のある人にだけ返し、権限が
 * 無ければ識別子と版と持株だけを返す。記録が無ければ null。読んだ識別子と版を監査に残す。
 */
export async function readShareholder(c: Context, id: string, personal: boolean) {
  const revisions = await c.shareholders.list(
    { id, history: true, offset: 0, limit: 100 },
    personal,
  )
  const latest = revisions[0]
  if (!latest) return null
  const links = latest.withheld ? null : await c.links.history(id)
  const holdings = listHoldings(holdingsOn(await c.movements.readAll(), null))
    .filter((holding) => holding.shareholder_id === id)
    .map(({ shareholder_id: _, ...holding }) => holding)
  return { shareholder: latest, revisions, links, holdings }
}
