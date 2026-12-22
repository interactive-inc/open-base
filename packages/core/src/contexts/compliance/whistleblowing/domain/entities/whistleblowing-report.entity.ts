import {
  WhistleblowingSubmissionValue,
  type WhistleblowingSubmission,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"

type WhistleblowingReportIdentity =
  | { type: "anonymous" }
  | { type: "named"; name: string; contact: string }
type WhistleblowingReportRelationship =
  | "other"
  | "employee"
  | "former_employee"
  | "officer"
  | "freelancer"
  | "former_freelancer"
  | null

type Props = Readonly<{
  kind:
    | "public_interest"
    | "power_harassment"
    | "sexual_harassment"
    | "maternity_harassment"
    | "customer_harassment"
    | "other"
  identity: WhistleblowingReportIdentity
  relationship: WhistleblowingReportRelationship
  subject: string
  body: string
  personnelActionIds: string[]
  sensitiveInformationConsent: boolean
}>

/**
 * 受け付けた通報。中身は受け付けたまま変えない。送った人のアカウント、主体、セッション、IPアドレスは持たない。
 */
export class WhistleblowingReportEntity {
  readonly kind
  readonly identity
  readonly relationship
  readonly subject
  readonly body
  readonly personnelActionIds
  readonly sensitiveInformationConsent

  private constructor(props: Props) {
    this.kind = props.kind
    this.identity = props.identity
    this.relationship = props.relationship
    this.subject = props.subject
    this.body = props.body
    this.personnelActionIds = props.personnelActionIds
    this.sensitiveInformationConsent = props.sensitiveInformationConsent
    Object.freeze(this)
  }

  /** 受け付けた日と翌日は同じ冪等キーの再送を受け付ける。 */
  static keyExpiresOn(today: string) {
    const date = new Date(today + "T00:00:00.000Z")

    date.setUTCDate(date.getUTCDate() + 2)

    return date.toISOString().slice(0, 10)
  }
  static receive(input: WhistleblowingSubmission): WhistleblowingReportEntity {
    const next = new WhistleblowingSubmissionValue(input)

    return new WhistleblowingReportEntity({
      kind: next.kind,
      identity: next.identity,
      relationship: next.relationship,
      subject: next.subject,
      body: next.body,
      personnelActionIds: next.personnel_action_ids,
      sensitiveInformationConsent: next.sensitive_information_consent,
    })
  }
}
