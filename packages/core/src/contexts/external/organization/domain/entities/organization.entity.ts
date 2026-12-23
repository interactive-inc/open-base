import { ConflictError } from "@open-base/core/lib/errors"
import type { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"

type Props = Readonly<{ version: OrganizationChangeValue }>

/**
 * 社外の組織の版。版は一つずつ足し、識別子は変えない。名称や法人番号の一致で別の組織と統合しない。外部リンクの一致は
 * 登録（`register`・`absorb`）でだけ照合に使い、そのときも組織を統合せず、見つけた一つの組織に版を足す。
 */
export class OrganizationEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: OrganizationChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("organization_revision_conflict")
    }

    return new OrganizationEntity({ version: command.carriedFrom(null) })
  }

  /** 登録で新しく作る最初の版。利用中で、法人番号は持たない。 */
  static register(id: string, registration: OrganizationRegistrationValue) {
    return new OrganizationEntity({
      version: new OrganizationChangeValue({
        id,
        expected_revision: 0,
        name: registration.name,
        aliases: registration.aliases.filter((alias) => alias !== registration.name),
        links: registration.links,
        corporate_number: null,
        status: "active",
        reason: registration.reason,
      }),
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: OrganizationChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("organization_revision_conflict")
    }

    if (command.id !== this.id) {
      return new ConflictError("invalid_organization_transition")
    }

    return new OrganizationEntity({ version: command.carriedFrom(this.version) })
  }

  /** 登録を受け、足りない外部リンクと別名を足した次の版。名称、法人番号、状態は変えない。足すものが無ければ null を返し、版を足さない。 */
  absorb(registration: OrganizationRegistrationValue) {
    const command = this.version.absorb(registration)

    if (command === null || command instanceof ConflictError) {
      return command
    }

    return new OrganizationEntity({ version: command })
  }

  /** この版を足した依頼の再送か。外部リンクを省いた依頼は、この版が引き継いだ値と比べる。 */
  isRecordOf(command: OrganizationChangeValue) {
    return this.version.carriedFrom(null).equals(command.carriedFrom(this.version))
  }

  /** 別の組織と重ならないかを確かめる法人番号。前の版と同じなら確かめ直さない。 */
  claimedCorporateNumber(previous: OrganizationEntity | null) {
    return this.version.corporate_number === previous?.version.corporate_number
      ? null
      : this.version.corporate_number
  }

  /** 別の組織と重ならないかを確かめる外部リンク。前の版が持つ外部リンクは確かめ直さない。 */
  claimedLinks(previous: OrganizationEntity | null) {
    return (this.version.links ?? []).filter((link) => !previous?.version.holds(link))
  }
}
