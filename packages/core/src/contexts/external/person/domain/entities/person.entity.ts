import {
  MAX_PERSON_ALIASES,
  personCommandSchema,
  type PersonCommand,
  type PersonRegistration,
} from "@open-base/core/external/person/domain/person-command"
import {
  MAX_EXTERNAL_LINKS,
  type ExternalLink,
} from "@open-base/core/lib/validation/external-link.schema"

export type PersonFailure =
  | "person_revision_conflict"
  | "invalid_person_transition"
  | "person_registration_limit_exceeded"
  | "person_internal_email"

/** 別名と外部リンクを省いた版に、前の版の値を引き継ぐ。項目の並びは命令の形にそろえる。 */
const carry = (command: PersonCommand, previous: PersonCommand | null) =>
  personCommandSchema.parse({
    ...command,
    aliases: command.aliases ?? previous?.aliases ?? [],
    links: command.links ?? previous?.links ?? [],
  })

/** 外部リンクの並びが同じ種類と ID の外部リンクを持つか。 */
const includesLink = (links: readonly ExternalLink[], link: ExternalLink) =>
  links.some((known) => known.kind === link.kind && known.id === link.id)

/**
 * 社外の人物の版。版は一つずつ足し、識別子は変えない。外部リンクの一致は登録（`register`・`absorb`）でだけ照合に使い、
 * そのときも人物を統合せず、見つけた一人の人物に版を足す。
 */
export class PersonEntity {
  private constructor(readonly snapshot: Readonly<PersonCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: PersonCommand | null,
    input: PersonCommand,
  ): PersonEntity | PersonFailure {
    const next = Object.freeze(carry(personCommandSchema.parse(input), previous))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "person_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_person_transition"
    return new PersonEntity(next)
  }

  /** 保存した版と同じ依頼の再送か。別名と外部リンクを省いた依頼は、保存した版が引き継いだ値と比べる。 */
  static isSameRequest(saved: PersonCommand, input: PersonCommand) {
    const command = personCommandSchema.parse(input)
    return JSON.stringify(carry(command, saved)) === JSON.stringify(carry(saved, null))
  }

  /** 登録で新しく作る人物の最初の版。利用中。 */
  static register(id: string, registration: PersonRegistration) {
    return new PersonEntity(
      Object.freeze(
        personCommandSchema.parse({
          id,
          expected_revision: 0,
          name: registration.name,
          kana: registration.kana,
          aliases: registration.aliases.filter((alias) => alias !== registration.name),
          links: registration.links,
          status: "active",
          reason: registration.reason,
        }),
      ),
    )
  }

  /**
   * 外部リンクで見つけた人物に登録を受け、足りない外部リンクと、渡した氏名を含む別名を足した次の版を返す。氏名、読み、
   * 状態は変えない。足すものが無ければ null を返し、版を足さない。
   */
  static absorb(
    current: PersonCommand,
    registration: PersonRegistration,
  ): PersonEntity | PersonFailure | null {
    const heldAliases = current.aliases ?? []
    const known = new Set([current.name, ...heldAliases])
    const aliases = [
      ...heldAliases,
      ...new Set([registration.name, ...registration.aliases].filter((alias) => !known.has(alias))),
    ]
    const heldLinks = current.links ?? []
    const links = [
      ...heldLinks,
      ...registration.links.filter((link) => !includesLink(heldLinks, link)),
    ]
    if (aliases.length === heldAliases.length && links.length === heldLinks.length) return null
    if (aliases.length > MAX_PERSON_ALIASES || links.length > MAX_EXTERNAL_LINKS)
      return "person_registration_limit_exceeded"
    return new PersonEntity(
      Object.freeze(
        personCommandSchema.parse({
          ...current,
          expected_revision: current.expected_revision + 1,
          aliases,
          links,
          reason: registration.reason,
        }),
      ),
    )
  }

  /** 別の人物と重ならないかを確かめる外部リンク。前の版が持つ外部リンクは確かめ直さない。 */
  claimedLinks(previous: PersonCommand | null): ExternalLink[] {
    return (this.snapshot.links ?? []).filter((link) => !includesLink(previous?.links ?? [], link))
  }

  /**
   * 社内の人のものでないことを確かめるメールアドレス。新しく持たせる種類 `email` の外部リンクの ID で、小文字にそろって
   * いる。前の版が持つメールアドレスは確かめ直さないので、後から社内の人のものになっても、人物を直すことと外すことはできる。
   */
  claimedEmails(previous: PersonCommand | null): string[] {
    return this.claimedLinks(previous)
      .filter((link) => link.kind === "email")
      .map((link) => link.id)
  }

  /** 社内の人のメールアドレスを持たせる版は、社外の人物として記録しない。 */
  refuseInternalEmail(internal: boolean): PersonEntity | PersonFailure {
    return internal ? "person_internal_email" : this
  }
}
