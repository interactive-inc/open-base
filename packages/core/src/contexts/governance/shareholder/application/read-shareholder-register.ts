import { composeShareholderRegister } from "@open-base/core/governance/shareholder/domain/values/shareholder-register.value"
import { viewShareholder } from "@open-base/core/governance/shareholder/domain/values/shareholder-view.value"
import type { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import type { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

type Context = Readonly<{
  classes: Pick<ShareClassRepository, "readAll">
  shareholders: Pick<ShareholderRepository, "readAll" | "disclose">
  movements: Pick<ShareholderMovementRepository, "readAll">
}>

/**
 * ある日の株主名簿を読む。その日に有効な種類の版と、その日までの異動を当てた持株を返し、持株のある株主だけをその日に
 * 有効な記載の版で並べる。個人の株主の氏名と住所は権限のある人にだけ返し、返す記載の識別子と版を返す前に監査に残す。
 */
export async function readShareholderRegister(c: Context, asOf: string, personal: boolean) {
  const [classes, shareholders, movements] = await Promise.all([
    c.classes.readAll(),
    c.shareholders.readAll(),
    c.movements.readAll(),
  ])
  const register = composeShareholderRegister({ asOf, classes, shareholders, movements })
  await c.shareholders.disclose(
    register.entries.map(({ shareholder }) => ({
      id: shareholder.id,
      revision: shareholder.revision,
    })),
    personal,
  )
  return {
    as_of: register.as_of,
    classes: register.classes,
    shareholders: register.entries.map(({ shareholder, holdings }) => ({
      ...viewShareholder(shareholder, personal),
      holdings: holdings.map(({ shareholder_id: _, ...holding }) => holding),
    })),
  }
}
