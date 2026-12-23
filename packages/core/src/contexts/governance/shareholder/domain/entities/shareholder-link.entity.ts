import { type ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { ShareholderLinkValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ShareholderLinkValue
}>

/** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
type ShareholderLinkContext = Readonly<{ decidedByHuman: boolean }>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。人が本人のセッションで根拠とともに記録し、名前や住所の一致では
 * 結び付けない。結び付けの無い記載を外す版と、同じ相手へ結び直す版は記録しない。
 */
export class ShareholderLinkEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(
    command: ShareholderLinkValue,
    context: ShareholderLinkContext,
  ): ShareholderLinkEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("shareholder_link_revision_conflict")
    }

    return ShareholderLinkEntity.decided(command, null, context)
  }

  /** 結び付けの記録は記載ごとに一つなので、株主の識別子で指す。 */
  get id() {
    return this.version.shareholder_id
  }

  get revision() {
    return this.version.revision
  }

  change(
    command: ShareholderLinkValue,
    context: ShareholderLinkContext,
  ): ShareholderLinkEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("shareholder_link_revision_conflict")
    }

    return ShareholderLinkEntity.decided(command, this.version, context)
  }

  private static decided(
    command: ShareholderLinkValue,
    previous: ShareholderLinkValue | null,
    context: ShareholderLinkContext,
  ): ShareholderLinkEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("shareholder_human_decision_required")
    }

    if (!command.changesSubject(previous)) {
      return new ConflictError("shareholder_link_unchanged")
    }

    return new ShareholderLinkEntity({ version: command })
  }
}
