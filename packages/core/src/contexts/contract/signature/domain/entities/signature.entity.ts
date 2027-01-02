import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { SignatureChangeValue } from "@open-base/core/contract/signature/domain/values/signature-change.value"

type Props = Readonly<{
  version: SignatureChangeValue
  /** この版で足した書類。保存のときに添付へ紐付ける。保存済みの版では空。 */
  addedDocuments: readonly SignatureChangeValue["documents"][number][]
}>

/**
 * 署名の記録。準備の間だけ中身を直せる。送った後は、だれに何を送ったかを変えず、締結か取り消しだけを足す。締結の後は、返ってきた
 * 原本を足せる。取引の検索項目だけを直す版では状態も書類も変えない。順番の入れ替わりや二重の結果は理由ごとの符号で断る。
 */
export class SignatureEntity {
  readonly version
  readonly addedDocuments

  constructor(props: Props) {
    this.version = props.version
    this.addedDocuments = props.addedDocuments
    Object.freeze(this)
  }

  /** 最初の版。準備か、紙や別の製品で済んだ署名の締結。 */
  static open(command: SignatureChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("signature_revision_conflict")
    }

    if (command.status !== "prepared" && command.status !== "completed") {
      return new ConflictError("signature_not_prepared")
    }

    return SignatureEntity.accept(
      { version: command.carriedFrom(null), addedDocuments: command.documents },
      today,
    )
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: SignatureChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("signature_revision_conflict")
    }

    const version = command.carriedFrom(this.version)

    if (version.reindexes(this.version)) {
      return SignatureEntity.accept({ version, addedDocuments: [] }, today)
    }

    if (this.version.transaction && !sameJson(version.transaction, this.version.transaction)) {
      return new ConflictError("signature_content_fixed")
    }

    const kept = new Set(this.version.documents.map((document) => JSON.stringify(document)))
    const added = command.documents.filter((document) => !kept.has(JSON.stringify(document)))

    if (this.version.status === "cancelled") {
      return new ConflictError("signature_cancelled")
    }

    if (
      this.version.status === "completed" &&
      (command.status !== "completed" || added.length === 0)
    ) {
      return new ConflictError("signature_completed")
    }

    if (
      this.version.status === "sent" &&
      (command.status === "prepared" || command.status === "sent")
    ) {
      return new ConflictError("signature_already_sent")
    }

    if (this.version.status === "prepared" && command.status === "completed") {
      return new ConflictError("signature_not_sent")
    }

    if (command.status !== "prepared" && !this.isContinuedBy(version)) {
      return new ConflictError("signature_content_fixed")
    }

    return SignatureEntity.accept({ version, addedDocuments: added }, today)
  }

  /** この版を足した依頼の再送か。省いた期限や検索項目は、この版が引き継いだものと比べる。 */
  isRecordOf(command: SignatureChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }

  /** 準備の後の版が、その版で決める項目のほかを変えていないか。足せる書類は、返ってきた原本だけにする。 */
  private isContinuedBy(next: SignatureChangeValue) {
    const kept = this.version.documents.length

    return (
      next.name === this.version.name &&
      sameJson(next.subject, this.version.subject) &&
      sameJson(next.recipients, this.version.recipients) &&
      sameJson(next.documents.slice(0, kept), this.version.documents) &&
      next.documents.slice(kept).every((document) => document.role === "signed") &&
      (next.status === "sent" ||
        (next.sent_on === this.version.sent_on &&
          next.expires_on === this.version.expires_on &&
          sameJson(next.external_document, this.version.external_document))) &&
      (this.version.status !== "completed" ||
        (next.completed_on === this.version.completed_on &&
          sameJson(next.signers, this.version.signers)))
    )
  }

  /**
   * 前の版によらない規則。起きていない日、期限を過ぎてからの送付、同じ中身の書類を断る。送った後は期限を直せないので、
   * 前に決めた期限のまま送ったことを、送るときに分かるようにする。
   */
  private static accept(props: Props, today: string) {
    if (props.version.isDatedAfter(today)) {
      return new ConflictError("signature_dated_in_future")
    }

    if (props.version.isSentAfterExpiry) {
      return new ConflictError("signature_sent_after_expiry")
    }

    if (props.version.repeatsDocument) {
      return new ConflictError("signature_document_repeated")
    }

    return new SignatureEntity(props)
  }
}
