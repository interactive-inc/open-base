import { z } from "zod"
import { attachmentEvidenceSchema } from "@open-base/core/system/attachment/lib/attachment-evidence"
import { ATTACHMENT_MAX_BYTE_SIZE } from "@open-base/core/system/attachment/lib/attachment-content-constants"
import {
  ATTACHMENT_RECORD_HEADER_MAX_SIZE,
  ATTACHMENT_RECORD_MAGIC,
  ATTACHMENT_RECORD_MAX_SIZE,
  ATTACHMENT_RECORD_PREFIX_SIZE,
} from "@open-base/core/system/attachment/lib/attachment-record-format"

const metadataSchema = attachmentEvidenceSchema
  .extend({
    ownerAccountId: z
      .string()
      .min(1)
      .max(255)
      .refine((value) => value.trim().length > 0),
    createdAt: z.string().datetime(),
    linkedAt: z.string().datetime(),
  })
  .strict()
const headerSchema = z.strictObject({ version: z.literal(1), attachment: metadataSchema })
type Metadata = z.output<typeof metadataSchema>

type Props = Readonly<{ metadata: Readonly<Metadata>; content: Uint8Array<ArrayBuffer> }>

/** 元添付の識別・名前・形式・所有者・日時と全バイトを、一つの保全本文へ固定する。 */
export class AttachmentRecordContentValue {
  readonly #content: Uint8Array<ArrayBuffer>

  readonly metadata: Readonly<Metadata>
  private constructor(props: Props) {
    this.metadata = props.metadata

    this.#content = props.content
    Object.freeze(this)
  }

  static async create(
    input: unknown,
    bytes: Uint8Array,
  ): Promise<AttachmentRecordContentValue | Error> {
    const parsed = metadataSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const metadata = parsed.data

    if (
      bytes.byteLength === 0 ||
      bytes.byteLength > ATTACHMENT_MAX_BYTE_SIZE ||
      bytes.byteLength !== metadata.byteSize ||
      Date.parse(metadata.createdAt) > Date.parse(metadata.linkedAt)
    ) {
      return new Error("attachment record size or chronology differs")
    }

    const content = new Uint8Array(bytes)

    const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", content))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")

    if (digest !== metadata.sha256) {
      return new Error("attachment record content differs")
    }

    return new AttachmentRecordContentValue({ metadata: Object.freeze(metadata), content })
  }

  contentBytes(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.#content)
  }

  static async restore(bytes: Uint8Array): Promise<AttachmentRecordContentValue | Error> {
    if (
      bytes.byteLength < ATTACHMENT_RECORD_PREFIX_SIZE ||
      bytes.byteLength > ATTACHMENT_RECORD_MAX_SIZE
    ) {
      return new Error("invalid attachment record size")
    }

    try {
      if (new TextDecoder().decode(bytes.subarray(0, 4)) !== ATTACHMENT_RECORD_MAGIC) {
        return new Error("invalid attachment record signature")
      }

      const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
        4,
        false,
      )

      if (
        size === 0 ||
        size > ATTACHMENT_RECORD_HEADER_MAX_SIZE ||
        ATTACHMENT_RECORD_PREFIX_SIZE + size > bytes.byteLength
      ) {
        return new Error("invalid attachment metadata size")
      }

      const header = headerSchema.safeParse(
        JSON.parse(
          new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
            bytes.subarray(ATTACHMENT_RECORD_PREFIX_SIZE, ATTACHMENT_RECORD_PREFIX_SIZE + size),
          ),
        ),
      )

      if (!header.success) {
        return header.error
      }

      return this.create(
        header.data.attachment,
        bytes.subarray(ATTACHMENT_RECORD_PREFIX_SIZE + size),
      )
    } catch (cause) {
      return new Error("attachment record cannot be restored", { cause })
    }
  }
}
