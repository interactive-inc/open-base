import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"

export type PrivacyNoticeChange = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  body: string
  published_on: string | null
  reason: string
}>

export class PrivacyNoticeValue {
  readonly id
  readonly expected_revision
  readonly title
  readonly body
  readonly published_on
  readonly reason

  constructor(props: Props) {
    const value = PrivacyNoticeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.body = value.body
    this.published_on = value.published_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /**
   * 保有個人データの公表事項（法32条）の版。事業者の名称、利用目的、請求の手続き、苦情の窓口などを本文に書く。公表した
   * 日を持ち、版を足して改める。
   */
  static readonly schema = z.strictObject({
    id: privacyFieldsRules.id,
    expected_revision: privacyFieldsRules.revision,
    title: privacyFieldsRules.text(200),
    body: privacyFieldsRules.text(20000),
    published_on: privacyFieldsRules.date.nullable(),
    reason: privacyFieldsRules.reason,
  })
}
