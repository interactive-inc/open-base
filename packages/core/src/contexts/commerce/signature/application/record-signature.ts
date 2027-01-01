import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { SignatureRepository } from "@open-base/core/commerce/signature/infrastructure/repositories/signature.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SignatureEntity } from "@open-base/core/commerce/signature/domain/entities/signature.entity"
import { SignatureChangeValue } from "@open-base/core/commerce/signature/domain/values/signature-change.value"
import { omitKeys } from "@open-base/core/lib/utils"

type Deps = Readonly<{
  signatureRepository: SignatureRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  subject: {
    type: "opportunity" | "quotation" | "contract" | "purchase"
    id: string
    revision: number
  } | null
  signers: {
    name: string
    contact: { id: string; revision: number } | null
    signed_on: string | null
  }[]
  documents: {
    role: "original" | "signed"
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  external_document: { service: string; id: string } | null
  status: "prepared" | "sent" | "completed" | "cancelled"
  sent_on: string | null
  expires_on?: string | null | undefined
  completed_on: string | null
  transaction?:
    | {
        on: string
        counterparty_name: string
        currency: string | null
        amount_minor: number | null
      }
    | null
    | undefined
  reason: string
  key: string
  today: string
  /** 指す先のその版が記録されているか。指す先が無ければ true。 */
  isSubjectKnown: boolean
  /** 指す先が、取り消した商談か。 */
  isSubjectCancelled: boolean
  /** 宛先が指す連絡先のその版が、全て記録されているか。 */
  areContactsKnown: boolean
}>

/**
 * 署名の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。外の書類は一つの記録だけが持つ。二つの
 * 記録が同じ書類を指すと、二重に送ったのか、書き間違えたのかを、後から見分けられないため。取り消した商談は新しく指せず、前から
 * 指す記録には結果を足せる。
 */
export class RecordSignature {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new SignatureChangeValue(
      omitKeys(props, ["key", "today", "isSubjectKnown", "isSubjectCancelled", "areContactsKnown"]),
    )

    const loaded = await this.deps.signatureRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const signature = loaded.latest
      ? loaded.latest.change(command, props.today)
      : SignatureEntity.open(command, props.today)

    if (signature instanceof ApplicationError) {
      return signature
    }

    if (!props.isSubjectKnown) {
      return new NotFoundError("signature_subject_not_found")
    }

    if (props.subject?.id !== loaded.latest?.version.subject?.id && props.isSubjectCancelled) {
      return new ConflictError("signature_opportunity_cancelled")
    }

    if (!props.areContactsKnown) {
      return new NotFoundError("signature_contact_not_found")
    }

    if (await this.deps.signatureRepository.isExternalDocumentTaken(command)) {
      return new ConflictError("signature_external_document_taken")
    }

    return this.deps.signatureRepository.save(signature, props.key)
  }
}
