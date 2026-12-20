import {
  MAX_ORGANIZATION_ALIASES,
  organizationCommandSchema,
  type OrganizationCommand,
  type OrganizationRegistration,
} from "@open-base/core/external/organization/domain/organization-command"
import {
  MAX_EXTERNAL_LINKS,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

export type OrganizationFailure =
  | "organization_revision_conflict"
  | "invalid_organization_transition"
  | "organization_registration_limit_exceeded"

/** 外部リンクを省いた版に、前の版の外部リンクを引き継ぐ。項目の並びは命令の形にそろえる。 */
const carryLinks = (command: OrganizationCommand, previous: OrganizationCommand | null) =>
  organizationCommandSchema.parse({ ...command, links: command.links ?? previous?.links ?? [] })

/** 外部リンクの並びが同じ種類と ID の外部リンクを持つか。 */
const includesLink = (links: readonly ExternalLink[], link: ExternalLink) =>
  links.some((known) => known.kind === link.kind && known.id === link.id)

/**
 * 社外の組織の版。版は一つずつ足し、識別子は変えない。名称や法人番号の一致で別の組織と統合しない。外部リンクの一致は
 * 登録（`register`・`absorb`）でだけ照合に使い、そのときも組織を統合せず、見つけた一つの組織に版を足す。
 */
export class OrganizationEntity {
  private constructor(readonly snapshot: Readonly<OrganizationCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: OrganizationCommand | null,
    input: OrganizationCommand,
  ): OrganizationEntity | OrganizationFailure {
    const next = Object.freeze(carryLinks(organizationCommandSchema.parse(input), previous))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "organization_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_organization_transition"
    return new OrganizationEntity(next)
  }

  /** 保存した版と同じ依頼の再送か。外部リンクを省いた依頼は、保存した版が引き継いだ外部リンクと比べる。 */
  static isSameRequest(saved: OrganizationCommand, input: OrganizationCommand) {
    const command = organizationCommandSchema.parse(input)
    return JSON.stringify(carryLinks(command, saved)) === JSON.stringify(carryLinks(saved, null))
  }

  /** 登録で新しく作る組織の最初の版。利用中で、法人番号は持たない。 */
  static register(id: string, registration: OrganizationRegistration) {
    return new OrganizationEntity(
      Object.freeze(
        organizationCommandSchema.parse({
          id,
          expected_revision: 0,
          name: registration.name,
          aliases: registration.aliases.filter((alias) => alias !== registration.name),
          links: registration.links,
          corporate_number: null,
          status: "active",
          reason: registration.reason,
        }),
      ),
    )
  }

  /**
   * 外部リンクで見つけた組織に登録を受け、足りない外部リンクと、渡した名称を含む別名を足した次の版を返す。名称、
   * 法人番号、状態は変えない。足すものが無ければ null を返し、版を足さない。
   */
  static absorb(
    current: OrganizationCommand,
    registration: OrganizationRegistration,
  ): OrganizationEntity | OrganizationFailure | null {
    const known = new Set([current.name, ...current.aliases])
    const aliases = [
      ...current.aliases,
      ...new Set([registration.name, ...registration.aliases].filter((alias) => !known.has(alias))),
    ]
    const held = current.links ?? []
    const links = [...held, ...registration.links.filter((link) => !includesLink(held, link))]
    if (aliases.length === current.aliases.length && links.length === held.length) return null
    if (aliases.length > MAX_ORGANIZATION_ALIASES || links.length > MAX_EXTERNAL_LINKS)
      return "organization_registration_limit_exceeded"
    return new OrganizationEntity(
      Object.freeze(
        organizationCommandSchema.parse({
          ...current,
          expected_revision: current.expected_revision + 1,
          aliases,
          links,
          reason: registration.reason,
        }),
      ),
    )
  }

  /** 別の組織と重ならないかを確かめる法人番号。前の版と同じなら確かめ直さない。 */
  claimedCorporateNumber(previous: OrganizationCommand | null) {
    const value = this.snapshot.corporate_number
    return value !== null && value !== previous?.corporate_number ? value : null
  }

  /** 別の組織と重ならないかを確かめる外部リンク。前の版が持つ外部リンクは確かめ直さない。 */
  claimedLinks(previous: OrganizationCommand | null): ExternalLink[] {
    return (this.snapshot.links ?? []).filter((link) => !includesLink(previous?.links ?? [], link))
  }
}
