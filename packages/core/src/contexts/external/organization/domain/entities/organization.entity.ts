import { ConflictError } from "@open-base/core/lib/errors"
import {
  OrganizationChangeValue,
  type OrganizationRegistration,
} from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  MAX_EXTERNAL_LINKS,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

/** 外部リンクを省いた版に、前の版の外部リンクを引き継ぐ。項目の並びは命令の形にそろえる。 */
const carryLinks = (command: OrganizationChangeValue, previous: OrganizationChangeValue | null) =>
  OrganizationChangeValue.schema.parse({
    id: command.id,
    expected_revision: command.expected_revision,
    name: command.name,
    aliases: command.aliases,
    corporate_number: command.corporate_number,
    status: command.status,
    ...(command.links === undefined ? {} : { links: command.links }),
    ...(command.reason === undefined ? {} : { reason: command.reason }),
    links: command.links ?? previous?.links ?? [],
  })

/** 外部リンクの並びが同じ種類と ID の外部リンクを持つか。 */
const includesLink = (links: readonly ExternalLink[], link: ExternalLink) =>
  links.some((known) => known.kind === link.kind && known.id === link.id)

type Props = Readonly<{
  id: string
  baseRevision: number
  name: string
  aliases: string[]
  corporateNumber: string | null
  status: "active" | "inactive"
  links: ExternalLink[] | undefined
  reason: string | undefined
}>

/**
 * 社外の組織の版。版は一つずつ足し、識別子は変えない。名称や法人番号の一致で別の組織と統合しない。外部リンクの一致は
 * 登録（`register`・`absorb`）でだけ照合に使い、そのときも組織を統合せず、見つけた一つの組織に版を足す。
 */
export class OrganizationEntity {
  readonly id
  readonly baseRevision
  readonly name
  readonly aliases
  readonly corporateNumber
  readonly status
  readonly links
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.name = props.name
    this.aliases = props.aliases
    this.corporateNumber = props.corporateNumber
    this.status = props.status
    this.links = props.links
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: OrganizationChangeValue | null,
    input: OrganizationChangeValue,
  ): OrganizationEntity | ConflictError {
    const next = Object.freeze(carryLinks(new OrganizationChangeValue(input), previous))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("organization_revision_conflict")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_organization_transition")
    }

    return new OrganizationEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      name: next.name,
      aliases: next.aliases,
      corporateNumber: next.corporate_number,
      status: next.status,
      links: next.links,
      reason: next.reason,
    })
  }

  /** 保存した版と同じ依頼の再送か。外部リンクを省いた依頼は、保存した版が引き継いだ外部リンクと比べる。 */
  static isSameRequest(saved: OrganizationChangeValue, input: OrganizationChangeValue) {
    const command = new OrganizationChangeValue(input)

    return JSON.stringify(carryLinks(command, saved)) === JSON.stringify(carryLinks(saved, null))
  }

  /** 登録で新しく作る組織の最初の版。利用中で、法人番号は持たない。 */
  static register(id: string, registration: OrganizationRegistration) {
    const fields = OrganizationChangeValue.schema.parse({
      id,
      expected_revision: 0,
      name: registration.name,
      aliases: registration.aliases.filter((alias) => alias !== registration.name),
      links: registration.links,
      corporate_number: null,
      status: "active",
      reason: registration.reason,
    })

    return new OrganizationEntity({
      id: fields.id,
      baseRevision: fields.expected_revision,
      name: fields.name,
      aliases: fields.aliases,
      corporateNumber: fields.corporate_number,
      status: fields.status,
      links: fields.links,
      reason: fields.reason,
    })
  }

  /**
   * 外部リンクで見つけた組織に登録を受け、足りない外部リンクと、渡した名称を含む別名を足した次の版を返す。名称、
   * 法人番号、状態は変えない。足すものが無ければ null を返し、版を足さない。
   */
  static absorb(
    current: OrganizationChangeValue,
    registration: OrganizationRegistration,
  ): OrganizationEntity | ConflictError | null {
    const known = new Set([current.name, ...current.aliases])

    const aliases = [
      ...current.aliases,
      ...new Set([registration.name, ...registration.aliases].filter((alias) => !known.has(alias))),
    ]

    const held = current.links ?? []
    const links = [...held, ...registration.links.filter((link) => !includesLink(held, link))]

    if (aliases.length === current.aliases.length && links.length === held.length) {
      return null
    }

    if (
      aliases.length > OrganizationChangeValue.MAX_ORGANIZATION_ALIASES ||
      links.length > MAX_EXTERNAL_LINKS
    ) {
      return new ConflictError("organization_registration_limit_exceeded")
    }

    const fields = OrganizationChangeValue.schema.parse({
      id: current.id,
      name: current.name,
      corporate_number: current.corporate_number,
      status: current.status,
      expected_revision: current.expected_revision + 1,
      aliases,
      links,
      reason: registration.reason,
    })

    return new OrganizationEntity({
      id: fields.id,
      baseRevision: fields.expected_revision,
      name: fields.name,
      aliases: fields.aliases,
      corporateNumber: fields.corporate_number,
      status: fields.status,
      links: fields.links,
      reason: fields.reason,
    })
  }

  /** 別の組織と重ならないかを確かめる法人番号。前の版と同じなら確かめ直さない。 */
  claimedCorporateNumber(previous: OrganizationChangeValue | null) {
    const value = this.corporateNumber

    return value !== null && value !== previous?.corporate_number ? value : null
  }

  /** 別の組織と重ならないかを確かめる外部リンク。前の版が持つ外部リンクは確かめ直さない。 */
  claimedLinks(previous: OrganizationChangeValue | null): ExternalLink[] {
    return (this.links ?? []).filter((link) => !includesLink(previous?.links ?? [], link))
  }
}
