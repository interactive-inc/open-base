type Props = Readonly<{
  domain: string
  maxAddressLength: number
  maxMessageBytes: number
  maxAttachments: number
  maxAttachmentBytes: number
  maxSubjectCharacters: number
}>

type DecodedMail = Readonly<{
  headers: readonly unknown[]
  subject?: string | undefined
  text?: string | undefined
  html?: string | undefined
  attachments: readonly Readonly<{
    filename: string | null
    mimeType: string
    content: ArrayBuffer | Uint8Array | string
  }>[]
}>

/** 受信専用のレポート。宛先の登録状況の確認や保存は行わない。 */
export class InboundReportPolicyValue {
  private readonly domain: string
  private readonly maxAddressLength: number
  private readonly maxMessageBytes: number
  private readonly maxAttachments: number
  private readonly maxAttachmentBytes: number
  private readonly maxSubjectCharacters: number

  constructor(props: Props) {
    if (
      !props.domain ||
      /[@\s]/u.test(props.domain) ||
      ![props.maxAddressLength, props.maxMessageBytes, props.maxSubjectCharacters].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      ![props.maxAttachments, props.maxAttachmentBytes].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      )
    ) {
      throw new RangeError("invalid_inbound_policy")
    }

    this.domain = props.domain.toLowerCase()
    this.maxAddressLength = props.maxAddressLength
    this.maxMessageBytes = props.maxMessageBytes
    this.maxAttachments = props.maxAttachments
    this.maxAttachmentBytes = props.maxAttachmentBytes
    this.maxSubjectCharacters = props.maxSubjectCharacters
    Object.freeze(this)
  }

  /** SMTP 封筒の宛先を登録簿で検索する前の絞り込み。ヘッダーは使わない。 */
  recipient(envelopeTo: string): string | null {
    const address = envelopeTo.toLowerCase()

    if (address.length > this.maxAddressLength || !address.endsWith("@" + this.domain)) {
      return null
    }

    const localLength = address.length - this.domain.length - 1

    return localLength > 0 && address.indexOf("@") === localLength ? address : null
  }

  /** MIME を開く前に転送サイズを確認する。 */
  acceptsSize(rawSize: number): boolean {
    return Number.isSafeInteger(rawSize) && rawSize > 0 && rawSize <= this.maxMessageBytes
  }

  read(mail: DecodedMail) {
    if (mail.headers.length === 0 || mail.text?.includes("\0")) {
      return new Error("invalid_message")
    }

    if (mail.attachments.length > this.maxAttachments) {
      return new Error("too_many_attachments")
    }

    const attachments: { name: string; contentType: string; bytes: Uint8Array<ArrayBuffer> }[] = []
    let total = 0
    let skipped = 0
    const decoder = new TextDecoder()

    for (const part of mail.attachments) {
      // 復号したバイト列だけを受け取る。
      if (typeof part.content === "string" || part.content.byteLength === 0) {
        return new Error("invalid_attachment")
      }

      total += part.content.byteLength

      if (total > this.maxAttachmentBytes) {
        return new Error("attachments_too_large")
      }

      const filename = part.filename?.normalize("NFKC").split(/[\\/]/u).at(-1)?.trim() ?? ""

      const binary = [
        "application/octet-stream",
        "binary/octet-stream",
        "application/binary",
      ].includes(part.mimeType)

      const pdf = part.mimeType === "application/pdf" || (binary && /\.pdf$/iu.test(filename))

      const csv =
        part.mimeType === "text/csv" ||
        part.mimeType === "application/csv" ||
        ((binary ||
          part.mimeType === "application/vnd.ms-excel" ||
          part.mimeType === "text/plain") &&
          /\.csv$/iu.test(filename))

      if (!pdf && !csv) {
        skipped++

        continue
      }

      // 元のバッファのうち、この添付に割り当てられた範囲だけを参照する。
      const bytes =
        part.content instanceof Uint8Array && part.content.buffer instanceof ArrayBuffer
          ? new Uint8Array(part.content.buffer, part.content.byteOffset, part.content.byteLength)
          : new Uint8Array(part.content)

      // PDF は末尾の欠落も検出する。CSV の文字コードを変えず、バイナリの誤添付を断る。
      const hasPdfHeader = decoder.decode(bytes.subarray(0, 5)) === "%PDF-"

      if (pdf && (!hasPdfHeader || !decoder.decode(bytes.subarray(-1024)).includes("%%EOF"))) {
        return new Error("invalid_pdf")
      }

      if (csv && (hasPdfHeader || bytes.includes(0))) {
        return new Error("invalid_csv")
      }

      const stem = filename
        .replace(/\.(?:pdf|csv)$/iu, "")
        .replace(/[^\p{L}\p{M}\p{N} _().-]+/gu, "_")
        .replace(/^[. ]+/u, "")

      const safe =
        Array.from(stem).slice(0, 116).join("").trim() || `report-${attachments.length + 1}`

      attachments.push({
        name: safe + (pdf ? ".pdf" : ".csv"),
        contentType: pdf ? "application/pdf" : "text/csv",
        bytes,
      })
    }

    const subject = Array.from(mail.subject?.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim() ?? "")
      .slice(0, this.maxSubjectCharacters)
      .join("")

    const text = mail.text?.trim() ?? ""
    const htmlOnly = !text && /\S/u.test(mail.html ?? "")

    if (!text && !htmlOnly && mail.attachments.length === 0) {
      return new Error("empty_message")
    }

    return { subject, text, htmlOnly, attachments, skipped }
  }
}
