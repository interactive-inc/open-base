import { ConflictError } from "@open-base/core/lib/errors"
import type { PersonRegistrationValue } from "@open-base/core/external/person/domain/values/person-registration.value"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"

type Props = Readonly<{ version: PersonChangeValue }>

/**
 * 社外の人物の版。版は一つずつ足し、識別子は変えない。外部リンクの一致は登録（`register`・`absorb`）でだけ照合に使い、
 * そのときも人物を統合せず、見つけた一人の人物に版を足す。
 */
export class PersonEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: PersonChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("person_revision_conflict")
    }

    return new PersonEntity({ version: command.carriedFrom(null) })
  }

  /** 登録で新しく作る最初の版。利用中。 */
  static register(id: string, registration: PersonRegistrationValue) {
    return new PersonEntity({
      version: new PersonChangeValue({
        id,
        expected_revision: 0,
        name: registration.name,
        kana: registration.kana,
        aliases: registration.aliases.filter((alias) => alias !== registration.name),
        links: registration.links,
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
  change(command: PersonChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("person_revision_conflict")
    }

    if (command.id !== this.id) {
      return new ConflictError("invalid_person_transition")
    }

    return new PersonEntity({ version: command.carriedFrom(this.version) })
  }

  /** 登録を受け、足りない外部リンクと別名を足した次の版。氏名、読み、状態は変えない。足すものが無ければ null を返し、版を足さない。 */
  absorb(registration: PersonRegistrationValue) {
    const command = this.version.absorb(registration)

    if (command === null || command instanceof ConflictError) {
      return command
    }

    return new PersonEntity({ version: command })
  }

  /** この版を足した依頼の再送か。別名と外部リンクを省いた依頼は、この版が引き継いだ値と比べる。 */
  isRecordOf(command: PersonChangeValue) {
    return this.version.carriedFrom(null).equals(command.carriedFrom(this.version))
  }

  /** 別の人物と重ならないかを確かめる外部リンク。前の版が持つ外部リンクは確かめ直さない。 */
  claimedLinks(previous: PersonEntity | null) {
    return (this.version.links ?? []).filter((link) => !previous?.version.holds(link))
  }

  /**
   * 社内の人のものでないことを確かめるメールアドレス。新しく持たせる種類 `email` の外部リンクの ID で、小文字にそろって
   * いる。前の版が持つメールアドレスは確かめ直さないので、後から社内の人のものになっても、人物を直すことと外すことはできる。
   */
  claimedEmails(previous: PersonEntity | null) {
    return this.claimedLinks(previous)
      .filter((link) => link.kind === "email")
      .map((link) => link.id)
  }
}
