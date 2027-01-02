import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"

type Props = Readonly<{
  id: string
  documents?: { attachment_id: string; sha256: string }[] | undefined
  recordedAt?: string | undefined
  revision: number
  status: ApplicationChangeValue["status"]
  erase_due_on: string | null
}>

/** 消去を判断するときに読む、候補者の一件の応募の最新の版。氏名や連絡先を持たない。 */
export class ApplicationRetentionValue {
  readonly documents
  readonly recordedAt
  readonly id
  readonly revision
  readonly status
  readonly erase_due_on

  constructor(props: Props) {
    this.documents = props.documents ?? []
    this.recordedAt = props.recordedAt
    this.id = props.id
    this.revision = props.revision
    this.status = props.status
    this.erase_due_on = props.erase_due_on
    Object.freeze(this)
  }

  /** 選考を終えているか。 */
  get isClosed() {
    return ApplicationChangeValue.isClosedStatus(this.status)
  }
}
