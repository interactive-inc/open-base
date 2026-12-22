import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  name: string
  aliases: string[]
  subject: { type: "person" | "organization"; id: string }
  status: "active" | "inactive"
  partyType: "individual" | "organization" | undefined
  relationships:
    | {
        role: "customer" | "supplier" | "partner"
        starts_on: string | null
        ends_on: string | null
      }[]
    | undefined
  reason: string | undefined
}>

export class CustomerEntity {
  readonly id
  readonly baseRevision
  readonly name
  readonly aliases
  readonly subject
  readonly status
  readonly partyType
  readonly relationships
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.name = props.name
    this.aliases = props.aliases
    this.subject = props.subject
    this.status = props.status
    this.partyType = props.partyType
    this.relationships = props.relationships
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 記録した版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  static isSame(recorded: CustomerChangeValue, change: CustomerChangeValue): boolean {
    return (
      JSON.stringify(new CustomerChangeValue(recorded)) ===
      JSON.stringify(new CustomerChangeValue(change))
    )
  }

  static change(previous: CustomerChangeValue | null, input: CustomerChangeValue) {
    const command = new CustomerChangeValue(input)

    if (
      previous
        ? previous.id !== command.id || previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    ) {
      return null
    }

    if (previous?.party_type && previous.party_type !== command.party_type) {
      return null
    }

    if (previous?.relationships && !command.relationships) {
      return null
    }

    if (
      previous &&
      (previous.subject.type !== command.subject.type || previous.subject.id !== command.subject.id)
    ) {
      return null
    }

    return new CustomerEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      name: command.name,
      aliases: command.aliases,
      subject: command.subject,
      status: command.status,
      partyType: command.party_type,
      relationships: command.relationships,
      reason: command.reason,
    })
  }
}
