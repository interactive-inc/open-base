import { ConflictError } from "@open-base/core/lib/errors"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"

type Props = Readonly<{ version: ResolutionArticlesValue }>

/**
 * 決議の省略に関する定款の定めの版。会社に一つの記録へ版を足し、有効日は前の版より前にしない。ある日に有効な版は、その日
 * までに有効になった最後の版。定款を変える手続きの適否と、定款の解釈はしない。
 */
export class ResolutionArticlesEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: ResolutionArticlesValue) {
    return command.expected_revision === 0
      ? new ResolutionArticlesEntity({ version: command })
      : new ConflictError("resolution_articles_revision_conflict")
  }

  /** ある日に有効な版。版の昇順に並んだ版から、その日までに有効になった最後の版を選ぶ。無ければ null。 */
  static selectEffective(versions: readonly ResolutionArticlesEntity[], on: string) {
    return versions.filter((version) => version.version.effective_on <= on).at(-1) ?? null
  }

  get id() {
    return ResolutionArticlesValue.RESOLUTION_ARTICLES_ID
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: ResolutionArticlesValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_articles_revision_conflict")
    }

    if (command.effective_on < this.version.effective_on) {
      return new ConflictError("resolution_articles_effective_backward")
    }

    return new ResolutionArticlesEntity({ version: command })
  }
}
