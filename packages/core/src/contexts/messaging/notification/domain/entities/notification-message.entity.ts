import { ValidationError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Reference = Readonly<{ type: string; id: string }>

type Props = Readonly<{
  id: string
  kind: string
  title: string
  body: string | null
  source: Reference | null
  action: Reference | null
  resourceScope: Reference | null
  priority: "low" | "normal" | "high" | "critical"
  sender: Readonly<{ accountId: string | null; label: string | null }> | null
  publicationKey: string | null
  recipients: ReadonlyArray<Readonly<{ id: string; accountId: string }>>
  createdAt: Date
}>

/** 省いた項目は、無いものとして扱う。`priority` は普通にする。 */
type Input = Pick<Props, "kind" | "title" | "createdAt"> &
  Partial<Omit<Props, "id" | "recipients">> &
  Readonly<{ recipientAccountIds: readonly string[] }>

/** 文字の数は、表の制約と同じくコードポイントで数える。表の制約は U+0000 の手前までしか数えないので、U+0000 は断る。 */
const textSchema = (limit: number, forbidden: RegExp) =>
  z
    .string()
    .refine(
      (value) =>
        value !== "" &&
        !value.includes("\0") &&
        !forbidden.test(value) &&
        Array.from(value).length <= limit,
    )

// D1 は対になっていないサロゲートを別の文字に替えて保存するので、先に断る。
const BROKEN = /\p{Cs}/u
const BROKEN_OR_CONTROL = /[\p{Cs}\p{Cc}]/u
const BROKEN_OR_CONTROL_EXCEPT_LINE_BREAKS = /\p{Cs}|[^\P{Cc}\t\n\r]/u

/** 業務の名前空間を頭に付けた語彙。種類と参照先の型に使う。 */
const vocabularySchema = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z][a-z0-9_-]{0,62}:[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u)

const referenceSchema = z.strictObject({ type: vocabularySchema, id: textSchema(512, BROKEN) })

const messageSchema = z.object({
  kind: vocabularySchema,
  title: textSchema(200, BROKEN_OR_CONTROL).refine((title) => title.trim() !== ""),
  body: textSchema(20_000, BROKEN_OR_CONTROL_EXCEPT_LINE_BREAKS)
    .refine((body) => body.trim() !== "")
    .nullable()
    .default(null),
  source: referenceSchema.nullable().default(null),
  action: referenceSchema.nullable().default(null),
  resourceScope: referenceSchema.nullable().default(null),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  sender: z
    .strictObject({
      accountId: z.string().nullable(),
      label: textSchema(512, BROKEN_OR_CONTROL).nullable(),
    })
    .nullable()
    .default(null),
  publicationKey: textSchema(512, BROKEN).nullable().default(null),
  recipientAccountIds: z
    .array(z.string())
    .min(1)
    .refine((accountIds) => new Set(accountIds).size === accountIds.length),
  createdAt: z.date(),
})

/**
 * 一通の通知の本文と届け先。書いた後は書き換えない。題名と本文は、表示する側が印付けとして解釈せず、
 * そのままの文字として見せる。受信者ごとの既読と非表示は `NotificationDeliveryEntity` が持つ。
 */
export class NotificationMessageEntity {
  readonly id: Props["id"]
  readonly kind: Props["kind"]
  readonly title: Props["title"]
  readonly body: Props["body"]
  readonly source: Props["source"]
  readonly action: Props["action"]
  readonly resourceScope: Props["resourceScope"]
  readonly priority: Props["priority"]
  /** 送り主。`label` は送った時点の名前で、後から書き換えない。業務が送る通知は `null`。 */
  readonly sender: Props["sender"]
  /** 同じ通知を二度届けないための鍵。送る側が決める。 */
  readonly publicationKey: Props["publicationKey"]
  readonly recipients: Props["recipients"]
  readonly createdAt: Props["createdAt"]

  constructor(props: Props) {
    this.id = props.id
    this.kind = props.kind
    this.title = props.title
    this.body = props.body
    this.source = props.source
    this.action = props.action
    this.resourceScope = props.resourceScope
    this.priority = props.priority
    this.sender = props.sender
    this.publicationKey = props.publicationKey
    this.recipients = props.recipients
    this.createdAt = props.createdAt
    Object.freeze(this)
  }

  /**
   * 新しい通知を作る。宛先は一人以上で、同じアカウントを二度書けない。宛先が一人のときは、通知と届け先に同じ識別子を
   * 使い、送った側と受け取った側が同じ値で指せるようにする。
   */
  static create(input: Input, uuid: () => string): NotificationMessageEntity | ValidationError {
    const parsed = messageSchema.safeParse(input)

    if (!parsed.success) {
      return new ValidationError("invalid_notification", undefined, { cause: parsed.error })
    }

    const id = uuid()

    return new NotificationMessageEntity({
      ...parsed.data,
      id,
      recipients: parsed.data.recipientAccountIds.map((accountId, _index, accountIds) => ({
        id: accountIds.length === 1 ? id : uuid(),
        accountId,
      })),
    })
  }
}
