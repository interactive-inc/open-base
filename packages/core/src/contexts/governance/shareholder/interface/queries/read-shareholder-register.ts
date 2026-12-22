import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { shareholderRegisterRules } from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"
import { shareholderViewRules } from "@open-base/core/governance/shareholder/lib/shareholder-view-rules"

type Props = Readonly<{ asOf: string; personal: boolean }>

/**
 * ある日の株主名簿を読む。その日に有効な種類の版と、その日までの異動を当てた持株を返し、持株のある株主だけをその日に
 * 有効な記載の版で並べる。個人の株主の氏名と住所は権限のある人にだけ返し、返す記載の識別子と版を返す前に監査に残す。
 */
export class ReadShareholderRegister {
  constructor(
    c: Context,
    private readonly sources: Readonly<{
      classesRepository: ShareClassRepository
      shareholdersRepository: ShareholderRepository
      movementsRepository: ShareholderMovementRepository
    }> = {
      classesRepository: new ShareClassRepository(c),
      shareholdersRepository: new ShareholderRepository(c),
      movementsRepository: new ShareholderMovementRepository(c),
    },
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const results = await Promise.all([
      this.sources.classesRepository.readAll(),
      this.sources.shareholdersRepository.readAll(),
      this.sources.movementsRepository.readAll(),
    ])
    const classes = results[0]
    const shareholders = results[1]
    const movements = results[2]
    const register = shareholderRegisterRules.composeShareholderRegister({
      asOf: props.asOf,
      classes,
      shareholders,
      movements,
    })
    await this.sources.shareholdersRepository.disclose(
      register.entries.map((entry) => ({
        id: entry.shareholder.id,
        revision: entry.shareholder.revision,
      })),
      props.personal,
    )
    return {
      as_of: register.as_of,
      classes: register.classes,
      shareholders: register.entries.map((entry) => ({
        ...shareholderViewRules.viewShareholder(entry.shareholder, props.personal),
        holdings: entry.holdings.map((holding) => omitKeys(holding, ["shareholder_id"])),
      })),
    }
  }
}
