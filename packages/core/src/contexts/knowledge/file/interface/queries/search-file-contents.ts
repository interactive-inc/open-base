import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadFileAttachment } from "@open-base/core/knowledge/file/interface/queries/read-file-attachment"
import { UnavailableError, ValidationError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
  term: string
  visibleTypes: ReadonlyArray<string>
  candidates: ReadonlyArray<
    Readonly<{
      id: string
      revision: number
      attachment_id: string
      content_type: string
      byte_size: number
    }>
  >
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
}>

/** 最新の本文だけを通常の監査付きの取り出しで調べる。検索索引に平文を複製しない。 */
export class SearchFileContents {
  static readonly limit = 4
  static readonly bytes = 256 * 1024

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (
      !props.term.trim() ||
      props.candidates.length > SearchFileContents.limit ||
      props.candidates.some(
        (file) => file.byte_size > SearchFileContents.bytes || !/^text\//i.test(file.content_type),
      )
    ) {
      return new ValidationError("file_content_query_invalid")
    }

    const term = props.term.normalize().toLowerCase()

    const matches = await Promise.all(
      props.candidates.map(async (file) => {
        const read = await new ReadFileAttachment(this.c).execute({
          fileId: file.id,
          revision: file.revision,
          attachmentId: file.attachment_id,
          storage: props.storage,
          range: undefined,
          visibleTypes: props.visibleTypes,
          hiddenProjectIds: props.hiddenProjectIds,
          latestOnly: true,
        })

        if (read instanceof Error) {
          return new UnavailableError("file_content_unavailable", undefined, { cause: read })
        }

        if (
          read.attachment.byteSize > SearchFileContents.bytes ||
          !/^text\//i.test(read.attachment.contentType)
        ) {
          await read.content.cancel()

          return new UnavailableError("file_content_unavailable")
        }

        const bytes = await new Response(read.content).arrayBuffer()

        try {
          const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)

          return text.normalize().toLowerCase().includes(term) ? file.id : null
        } catch {
          // 文字の指定が異なる本文は、置き換えた文字で一致させない。
          return null
        }
      }),
    )

    const failed = matches.find((result) => result instanceof Error)

    return failed ?? new Set(matches.filter((result) => typeof result === "string"))
  }
}
