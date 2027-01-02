import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 保有個人データの公表事項（法32条）の版。事業者の名称、利用目的、請求の手続き、苦情の窓口などを本文に書く。公表した
 * 日を持ち、版を足して改める。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  title: text(200),
  body: text(20000),
  published_on: date.nullable(),
  reason: text(3000),
})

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
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.body = value.body
    this.published_on = value.published_on
    this.reason = value.reason
    Object.freeze(this)
  }
}
