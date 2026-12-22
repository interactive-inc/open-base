import {
  ResolutionArticlesValue,
  type ResolutionArticlesCommand,
} from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"

export type ResolutionArticlesFailure =
  | "resolution_articles_revision_conflict"
  | "resolution_articles_effective_backward"

/** 保存した定款の定めの版。記録の識別子は会社に一つ。 */
export type StoredResolutionArticles = ResolutionArticlesCommand & { id: string }

type Props = Readonly<{
  baseRevision: number
  boardWrittenResolution: boolean
  effectiveOn: string
  articleReference: string
  document: { attachment_id: string; sha256: string } | null
  reason: string
  id: string
}>

/**
 * 決議の省略に関する定款の定めの版。会社に一つの記録へ版を足し、有効日は前の版より前にしない。ある日に有効な版は、その日
 * までに有効になった最後の版。定款を変える手続きの適否と、定款の解釈はしない。
 */
export class ResolutionArticlesEntity {
  readonly baseRevision
  readonly boardWrittenResolution
  readonly effectiveOn
  readonly articleReference
  readonly document
  readonly reason
  readonly id

  private constructor(props: Props) {
    this.baseRevision = props.baseRevision
    this.boardWrittenResolution = props.boardWrittenResolution
    this.effectiveOn = props.effectiveOn
    this.articleReference = props.articleReference
    this.document = props.document
    this.reason = props.reason
    this.id = props.id
    Object.freeze(this)
  }

  static change(
    previous: ResolutionArticlesCommand | null,
    input: ResolutionArticlesCommand,
  ): ResolutionArticlesEntity | ResolutionArticlesFailure {
    const command = new ResolutionArticlesValue(input)
    if ((previous?.expected_revision ?? -1) + 1 !== command.expected_revision)
      return "resolution_articles_revision_conflict"
    if (previous && command.effective_on < previous.effective_on)
      return "resolution_articles_effective_backward"
    return new ResolutionArticlesEntity({
      baseRevision: command.expected_revision,
      boardWrittenResolution: command.board_written_resolution,
      effectiveOn: command.effective_on,
      articleReference: command.article_reference,
      document: command.document,
      reason: command.reason,
      id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID,
    })
  }
}

/** ある日に有効な版。版の昇順に並んだ版から、その日までに有効になった最後の版を選ぶ。無ければ null。 */
export function articlesOn<T extends Pick<ResolutionArticlesCommand, "effective_on">>(
  versions: ReadonlyArray<T>,
  on: string,
) {
  return versions.filter((version) => version.effective_on <= on).at(-1) ?? null
}
