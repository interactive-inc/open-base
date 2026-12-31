import { ConflictError } from "@open-base/core/lib/errors"
import type { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import type { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import { RetentionPeriodValue } from "@open-base/core/governance/resolution/domain/values/retention-period.value"
import type { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import type { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: WrittenResolutionValue
  /** 対象者、監査役、提案した人ごとに固定した、提案した日の版。 */
  frozen: FrozenReferencesValue
  /** 提案した日に有効な定款の定めの版。取締役会の提案だけが持つ。 */
  articlesRevision: number | null
}>

/** 提案の状態を決めるのは、記録済みの意思表示の内容だけ。 */
type Consents = ReadonlyArray<Readonly<{ version: WrittenConsentValue }>>

/** 提案の版を足すときに読む、会社の今日、固定した版、提案した日に有効な定款の定め。 */
type WrittenResolutionContext = Readonly<{
  today: string
  frozen: FrozenReferencesValue
  /** 提案した日に有効な定款の定めの版。取締役会の提案だけが使う。 */
  articles: ResolutionArticlesEntity | null
}>

/**
 * 決議の省略の提案の版。会議体は最初の版から変えず、取り下げた提案と、決議があったとみなされた提案には版を足さない。
 * 同意か異議が一つでも記録された提案は、内容を変えずに取り下げることだけを許す。提案した日は今日より後にしない。取締役会
 * の提案は、提案した日に有効な定款の定めが取締役会の決議の省略を定めていることを求め、その版を固定する。対象者と監査役は
 * 一人を一度だけ数え、再任の日に前と後の任期で同じ人を重ねると拒む。提案した人は対象者を兼ねてよい。
 */
export class WrittenResolutionEntity {
  readonly version
  readonly frozen
  readonly articlesRevision

  constructor(props: Props) {
    this.version = props.version
    this.frozen = props.frozen
    this.articlesRevision = props.articlesRevision
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: WrittenResolutionValue, context: WrittenResolutionContext) {
    if (command.expected_revision !== 0) {
      return new ConflictError("resolution_written_revision_conflict")
    }

    return WrittenResolutionEntity.settle(command, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /**
   * 記録した意思表示から求めた、提案の状態。取り下げた、監査役が異議を述べた、同意を待っている、決議があったとみなされた。
   * 決議になるのは、提案中のまま対象者の全員の同意がそろい、監査役の異議が無いときだけ。決議の日時は最後の同意が届いた
   * 日時にする。`dateOf` は届いた日時を会社の暦日に直す関数で、合成側が会社の時刻の地域で用意する。決議が有効かは判定
   * しない。
   */
  stateOf(consents: Consents, dateOf: (instant: string) => string) {
    if (this.version.status === "withdrawn") {
      return { status: "withdrawn" as const }
    }

    const objected = consents
      .filter(
        (consent) =>
          consent.version.kind === "objection" &&
          this.version.asks(consent.version.target_id, "objection"),
      )
      .map((consent) => consent.version.target_id)

    if (objected.length > 0) {
      return { status: "objected" as const, objected_by: objected }
    }

    const consented = new Map(
      consents
        .filter((consent) => consent.version.kind === "consent")
        .map((consent) => [consent.version.target_id, consent.version.declared_at]),
    )

    const missing = this.version.targets
      .map((target) => target.id)
      .filter((targetId) => !consented.has(targetId))

    if (missing.length > 0) {
      return { status: "pending" as const, missing }
    }

    const resolvedAt = this.version.targets
      .map((target) => consented.get(target.id)!)
      .reduce((latest, at) => (Date.parse(at) > Date.parse(latest) ? at : latest))

    const resolvedOn = dateOf(resolvedAt)

    return {
      status: "resolved" as const,
      resolved_at: resolvedAt,
      resolved_on: resolvedOn,
      // 同意の書面は、決議があったとみなされた日から本店に10年（会社法319条2項、371条1項）。
      retention: [
        new RetentionPeriodValue({
          document: "written_consents",
          place: "head_office",
          years: 10,
          from: resolvedOn,
        }),
      ],
    }
  }

  /** 次の版。意思表示が記録された提案は、内容を変えずに取り下げることだけを許す。 */
  change(
    command: WrittenResolutionValue,
    context: WrittenResolutionContext & Readonly<{ consents: Consents }>,
  ) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_written_revision_conflict")
    }

    if (command.body !== this.version.body) {
      return new ConflictError("resolution_written_body_fixed")
    }

    if (this.version.status === "withdrawn") {
      return new ConflictError("resolution_written_closed")
    }

    // 決議になったかだけを見るので、決議の日の暦日は使わない。
    if (this.stateOf(context.consents, (at) => at.slice(0, 10)).status === "resolved") {
      return new ConflictError("resolution_written_resolved")
    }

    if (
      context.consents.length > 0 &&
      (command.status !== "withdrawn" || !command.hasSameContent(this.version))
    ) {
      return new ConflictError("resolution_written_declared")
    }

    return WrittenResolutionEntity.settle(command, context)
  }

  /** 最初の版と次の版に共通の確かめ。固定した版が相手と合わないのは、組み立てる側の誤りなので例外にする。 */
  private static settle(command: WrittenResolutionValue, context: WrittenResolutionContext) {
    if (command.proposed_on > context.today) {
      return new ConflictError("resolution_written_proposed_in_future")
    }

    const articles = command.body === "board" ? context.articles : null

    if (command.body === "board" && !articles?.version.board_written_resolution) {
      return new ConflictError("resolution_articles_not_provided")
    }

    if (!command.references.isFrozenBy(context.frozen)) {
      throw new Error("frozen references do not match the targets")
    }

    if (command.asksHolderTwice(context.frozen)) {
      return new ConflictError("resolution_officer_holder_duplicate")
    }

    return new WrittenResolutionEntity({
      version: command,
      frozen: context.frozen,
      articlesRevision: articles?.revision ?? null,
    })
  }
}
