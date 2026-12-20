import {
  RESOLUTION_ARTICLES_ID,
  resolutionArticlesCommandSchema,
  type ResolutionArticlesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"

export type ResolutionArticlesFailure =
  | "resolution_articles_revision_conflict"
  | "resolution_articles_effective_backward"

/** 保存した定款の定めの版。記録の識別子は会社に一つ。 */
export type StoredResolutionArticles = ResolutionArticlesCommand & { id: string }

/**
 * 決議の省略に関する定款の定めの版。会社に一つの記録へ版を足し、有効日は前の版より前にしない。ある日に有効な版は、その日
 * までに有効になった最後の版。定款を変える手続きの適否と、定款の解釈はしない。
 */
export class ResolutionArticlesEntity {
  private constructor(readonly snapshot: Readonly<StoredResolutionArticles>) {
    Object.freeze(this)
  }

  static change(
    previous: ResolutionArticlesCommand | null,
    input: ResolutionArticlesCommand,
  ): ResolutionArticlesEntity | ResolutionArticlesFailure {
    const command = resolutionArticlesCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== command.expected_revision)
      return "resolution_articles_revision_conflict"
    if (previous && command.effective_on < previous.effective_on)
      return "resolution_articles_effective_backward"
    return new ResolutionArticlesEntity(Object.freeze({ id: RESOLUTION_ARTICLES_ID, ...command }))
  }
}

/** ある日に有効な版。版の昇順に並んだ版から、その日までに有効になった最後の版を選ぶ。無ければ null。 */
export function articlesOn<T extends Pick<ResolutionArticlesCommand, "effective_on">>(
  versions: ReadonlyArray<T>,
  on: string,
) {
  return versions.filter((version) => version.effective_on <= on).at(-1) ?? null
}
