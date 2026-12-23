import { UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import { SelectEffectiveRegulationsService } from "@open-base/core/governance/regulation/domain/services/select-effective-regulations.service"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"

const selectEffectiveRegulationsService = new SelectEffectiveRegulationsService()

/** 一度に読む確定の版の上限。超えるときは種類で絞らせる。 */
const MAX_VERSIONS = 1000

type Props = Readonly<{ on: string; kind?: RegulationChangeValue["kind"] }>

/**
 * ある日に有効で、その日までに周知を記録した規程と協定の版を返す。他のcontextが協定の上限の値を読むときに使い、
 * 結果の規程の識別子、版、通し番号を自分の記録に残す。周知の記録の無い版は `withheld` に分け、施行済みとして
 * 渡さない。版が多すぎて読み切れなければ `regulation_versions_too_many` を返す。
 */
export class ReadEffectiveRegulations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const versions = await new RegulationRepository(this.c).listEffective({
      on: props.on,
      kind: props.kind,
      limit: MAX_VERSIONS + 1,
    })

    if (versions.length > MAX_VERSIONS) {
      return new UnprocessableError("regulation_versions_too_many")
    }

    return selectEffectiveRegulationsService.selectEffectiveRegulations(versions, props.on)
  }
}
