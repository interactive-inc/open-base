import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import type { ApplicationError } from "@open-base/core/lib/errors"

/** 引き渡しの結果。対応の記録にそのまま残す。 */
type PrivacyErasureOutcome = Extract<PrivacyActionEntity["action"], { kind: "erasure" }>["outcome"]

/** 請求者の問い合わせを書き出した結果。見えなかった記録は件数だけを持つ。 */
type PrivacyInquiryExport = Readonly<{
  records: { id: string; revision: number }[]
  withheld: number
  exported: unknown
}>

/**
 * この業務が直接は知らない所有者（問い合わせ、従業員の個人データの消去の申請）への引き渡し。所有者の操作を呼び、
 * 記録を直接は消さない。同じ対応の識別子で何度呼んでも、所有者の側で一度だけ受け付ける。
 */
export interface PrivacyRecordOwners {
  /** 社外の人物の問い合わせを書き出す。書き出しは返す前に監査に残す。 */
  exportInquiries(
    props: Readonly<{ personId: string }>,
  ): Promise<PrivacyInquiryExport | ApplicationError>
  eraseInquiry(
    props: Readonly<{
      inquiryId: string
      requester: { type: "person"; person_id: string } | { type: "employee"; employee_id: string }
      basis: "retention_expired" | "individual_number" | "requester_request"
      actionId: string
    }>,
  ): Promise<PrivacyErasureOutcome | ApplicationError>
  prepareHealthErasure(
    props: Readonly<{
      target: {
        type: "health"
        employee_id: string
        preservation: "clear" | "held"
        preservation_reference: string
        application_number: number | null
      }
      requestId: string
      actionId: string
      preview: boolean
    }>,
  ): Promise<
    | ApplicationError
    | Readonly<{
        counts: { erased: number; retained: number; retained_until: string | null }
        statements?: readonly D1PreparedStatement[] | undefined
        approval_payload?: Readonly<Record<string, string>> | undefined
        procedure?: string | undefined
        document_count?: number | undefined
      }>
  >
  requestEmployeeErasure(
    props: Readonly<{ employeeId: string; templateCode: string; actionId: string }>,
  ): Promise<PrivacyErasureOutcome | ApplicationError>
}
