import { InvalidAuditCursorError } from "@open-base/core/company/audit/domain/errors"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { bytesToBase64Url } from "@open-base/core/lib/utils"
import { z } from "zod"

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/u
const FILTER_FINGERPRINT_PATTERN = /^[A-Za-z0-9_-]{22}$/u
const BASE36_INTEGER_PATTERN = /^-?(?:0|[1-9a-z][0-9a-z]*)$/u

const anchorSchema = z.tuple([
  z
    .number()
    .int()
    .safe()
    .refine((value) => Number.isFinite(new Date(value * 1_000).getTime())),
  z.number().int().safe(),
])

type Anchor = z.infer<typeof anchorSchema>

const cursorSchema = z
  .strictObject({
    version: z.literal(2),
    direction: z.enum(["next", "previous"]),
    snapshotMaxId: z.number().int().safe(),
    limit: z.number().int().min(1).max(100),
    filterFingerprint: z.string().regex(FILTER_FINGERPRINT_PATTERN),
    sourceFirst: anchorSchema,
    sourceLast: anchorSchema,
    sourceHasPrevious: z.boolean(),
    sourceHasNext: z.boolean(),
    targetFirst: anchorSchema.nullable(),
    targetLast: anchorSchema.nullable(),
    targetHasPrevious: z.boolean().nullable(),
    targetHasNext: z.boolean().nullable(),
  })
  .superRefine((value, context) => {
    const targetValues = [
      value.targetFirst,
      value.targetLast,
      value.targetHasPrevious,
      value.targetHasNext,
    ]
    if (
      !targetValues.every((entry) => entry === null) &&
      targetValues.some((entry) => entry === null)
    ) {
      context.addIssue({ code: "custom", message: "target page range must be complete" })
    }
    const rangeIsDescending = (first: Anchor, last: Anchor) =>
      first[0] > last[0] || (first[0] === last[0] && first[1] >= last[1])
    if (!rangeIsDescending(value.sourceFirst, value.sourceLast)) {
      context.addIssue({ code: "custom", message: "source page range is reversed" })
    }
    if (
      value.targetFirst !== null &&
      value.targetLast !== null &&
      !rangeIsDescending(value.targetFirst, value.targetLast)
    ) {
      context.addIssue({ code: "custom", message: "target page range is reversed" })
    }
    if (
      value.sourceFirst[1] > value.snapshotMaxId ||
      value.sourceLast[1] > value.snapshotMaxId ||
      (value.targetFirst?.[1] ?? value.snapshotMaxId) > value.snapshotMaxId ||
      (value.targetLast?.[1] ?? value.snapshotMaxId) > value.snapshotMaxId
    ) {
      context.addIssue({ code: "custom", message: "page range exceeds the snapshot" })
    }
    if (
      (value.direction === "next" && !value.sourceHasNext) ||
      (value.direction === "previous" && !value.sourceHasPrevious)
    ) {
      context.addIssue({ code: "custom", message: "cursor direction is unavailable" })
    }
  })

type Props = Readonly<z.infer<typeof cursorSchema>>

/** 一ページの範囲。両端の発生秒と記録順、前後に続きがあるか。 */
type PageRange = Readonly<{
  first: Anchor
  last: Anchor
  hasPrevious: boolean
  hasNext: boolean
}>

type PackedCursor = readonly [
  2,
  "n" | "p",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string | null,
  string | null,
  string | null,
  string | null,
  number | null,
]

/**
 * 監査の一覧の位置。見ていたページ（source）と、戻る先のページ（target）の範囲を持つ。
 * 位置だけを表し、認可には使わない。文字列は唯一の正準形だけを受け付ける。
 */
export class AuditCursorValue {
  static readonly maxLength = 256

  readonly version: Props["version"]
  readonly direction: Props["direction"]
  readonly snapshotMaxId: Props["snapshotMaxId"]
  readonly limit: Props["limit"]
  readonly filterFingerprint: Props["filterFingerprint"]
  readonly sourceFirst: Props["sourceFirst"]
  readonly sourceLast: Props["sourceLast"]
  readonly sourceHasPrevious: Props["sourceHasPrevious"]
  readonly sourceHasNext: Props["sourceHasNext"]
  readonly targetFirst: Props["targetFirst"]
  readonly targetLast: Props["targetLast"]
  readonly targetHasPrevious: Props["targetHasPrevious"]
  readonly targetHasNext: Props["targetHasNext"]

  private constructor(props: Props) {
    this.version = props.version
    this.direction = props.direction
    this.snapshotMaxId = props.snapshotMaxId
    this.limit = props.limit
    this.filterFingerprint = props.filterFingerprint
    this.sourceFirst = props.sourceFirst
    this.sourceLast = props.sourceLast
    this.sourceHasPrevious = props.sourceHasPrevious
    this.sourceHasNext = props.sourceHasNext
    this.targetFirst = props.targetFirst
    this.targetLast = props.targetLast
    this.targetHasPrevious = props.targetHasPrevious
    this.targetHasNext = props.targetHasNext
    Object.freeze(this)
  }

  static create(props: Props): AuditCursorValue {
    const parsed = cursorSchema.safeParse(props)

    if (!parsed.success) {
      throw new InvalidAuditCursorError(parsed.error)
    }

    return new AuditCursorValue(parsed.data)
  }

  static decode(token: string): AuditCursorValue {
    try {
      if (
        typeof token !== "string" ||
        token.length === 0 ||
        token.length > AuditCursorValue.maxLength ||
        !BASE64URL_PATTERN.test(token)
      ) {
        throw new InvalidAuditCursorError()
      }

      const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        AuditCursorValue.base64UrlToBytes(token),
      )

      const cursor = AuditCursorValue.unpack(JSON.parse(json))

      if (cursor.encode() !== token) {
        throw new InvalidAuditCursorError()
      }

      return cursor
    } catch (error) {
      if (error instanceof CompanyValidationError) {
        throw error
      }

      throw new InvalidAuditCursorError(error)
    }
  }

  get source(): PageRange {
    return {
      first: this.sourceFirst,
      last: this.sourceLast,
      hasPrevious: this.sourceHasPrevious,
      hasNext: this.sourceHasNext,
    }
  }

  /** 一度見たページへ戻る位置でだけ持つ。 */
  get target(): PageRange | null {
    if (
      this.targetFirst === null ||
      this.targetLast === null ||
      this.targetHasPrevious === null ||
      this.targetHasNext === null
    ) {
      return null
    }

    return {
      first: this.targetFirst,
      last: this.targetLast,
      hasPrevious: this.targetHasPrevious,
      hasNext: this.targetHasNext,
    }
  }

  encode(): string {
    const token = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(this.pack())))

    if (token.length > AuditCursorValue.maxLength) {
      throw new InvalidAuditCursorError()
    }

    return token
  }

  private pack(): PackedCursor {
    const hasTarget = this.targetFirst !== null

    return [
      2,
      this.direction === "next" ? "n" : "p",
      AuditCursorValue.encodeInteger(this.snapshotMaxId),
      this.limit,
      this.filterFingerprint,
      AuditCursorValue.encodeInteger(this.sourceFirst[0]),
      AuditCursorValue.encodeInteger(this.sourceFirst[1]),
      AuditCursorValue.encodeInteger(this.sourceLast[0]),
      AuditCursorValue.encodeInteger(this.sourceLast[1]),
      AuditCursorValue.flags(this.sourceHasPrevious, this.sourceHasNext),
      hasTarget ? AuditCursorValue.encodeInteger(this.targetFirst?.[0] ?? 0) : null,
      hasTarget ? AuditCursorValue.encodeInteger(this.targetFirst?.[1] ?? 0) : null,
      hasTarget ? AuditCursorValue.encodeInteger(this.targetLast?.[0] ?? 0) : null,
      hasTarget ? AuditCursorValue.encodeInteger(this.targetLast?.[1] ?? 0) : null,
      hasTarget
        ? AuditCursorValue.flags(this.targetHasPrevious ?? false, this.targetHasNext ?? false)
        : null,
    ]
  }

  private static base64UrlToBytes(token: string): Uint8Array {
    const paddingLength = (4 - (token.length % 4)) % 4
    const base64 = token.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat(paddingLength)
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }

    return bytes
  }

  private static encodeInteger(value: number): string {
    if (!Number.isSafeInteger(value)) {
      throw new InvalidAuditCursorError()
    }

    return value.toString(36)
  }

  private static decodeInteger(value: unknown): number {
    if (typeof value !== "string" || !BASE36_INTEGER_PATTERN.test(value)) {
      throw new InvalidAuditCursorError()
    }

    const decoded = Number.parseInt(value, 36)

    if (!Number.isSafeInteger(decoded) || AuditCursorValue.encodeInteger(decoded) !== value) {
      throw new InvalidAuditCursorError()
    }

    return decoded
  }

  private static flags(hasPrevious: boolean, hasNext: boolean): number {
    return (hasPrevious ? 1 : 0) | (hasNext ? 2 : 0)
  }

  private static unpackFlags(value: unknown): readonly [boolean, boolean] {
    if (!Number.isInteger(value) || typeof value !== "number" || value < 0 || value > 3) {
      throw new InvalidAuditCursorError()
    }

    return [(value & 1) !== 0, (value & 2) !== 0]
  }

  /** packと同じ並びの十五項目から戻す。 */
  private static unpack(value: unknown): AuditCursorValue {
    if (!Array.isArray(value) || value.length !== 15) {
      throw new InvalidAuditCursorError()
    }

    if (value[0] !== 2 || (value[1] !== "n" && value[1] !== "p")) {
      throw new InvalidAuditCursorError()
    }

    if (!Number.isInteger(value[3]) || typeof value[3] !== "number") {
      throw new InvalidAuditCursorError()
    }

    if (typeof value[4] !== "string") {
      throw new InvalidAuditCursorError()
    }

    const sourceSides = AuditCursorValue.unpackFlags(value[9])
    const hasTarget = value[10] !== null
    const targetValues = [value[10], value[11], value[12], value[13]]

    if (hasTarget !== targetValues.every((entry) => entry !== null)) {
      throw new InvalidAuditCursorError()
    }

    if (hasTarget !== (value[14] !== null)) {
      throw new InvalidAuditCursorError()
    }

    const targetSides = hasTarget ? AuditCursorValue.unpackFlags(value[14]) : [null, null]

    return AuditCursorValue.create({
      version: 2,
      direction: value[1] === "n" ? "next" : "previous",
      snapshotMaxId: AuditCursorValue.decodeInteger(value[2]),
      limit: value[3],
      filterFingerprint: value[4],
      sourceFirst: [
        AuditCursorValue.decodeInteger(value[5]),
        AuditCursorValue.decodeInteger(value[6]),
      ],
      sourceLast: [
        AuditCursorValue.decodeInteger(value[7]),
        AuditCursorValue.decodeInteger(value[8]),
      ],
      sourceHasPrevious: sourceSides[0],
      sourceHasNext: sourceSides[1],
      targetFirst: hasTarget
        ? [AuditCursorValue.decodeInteger(value[10]), AuditCursorValue.decodeInteger(value[11])]
        : null,
      targetLast: hasTarget
        ? [AuditCursorValue.decodeInteger(value[12]), AuditCursorValue.decodeInteger(value[13])]
        : null,
      targetHasPrevious: targetSides[0],
      targetHasNext: targetSides[1],
    })
  }
}
