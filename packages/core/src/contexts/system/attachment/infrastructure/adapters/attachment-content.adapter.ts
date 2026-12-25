import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentChunkCipherValue } from "@open-base/core/system/attachment/domain/values/attachment-chunk-cipher.value"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import type { AttachmentRangeValue } from "@open-base/core/system/attachment/domain/values/attachment-range.value"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"

/** 配備の保存先と鍵。 */
type Storage = Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>

/**
 * 添付の本体を、暗号化しながら保存先へ書き、復号しながら返す。どちらもかたまり（1 MiB）ずつ流し、本体の全部をメモリに
 * 載せない。返す内容は、開けることを確かめたかたまりだけにする。
 */
export class AttachmentContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 届いた本体を書き、その SHA-256 を返す。届いた量が申告と違うか、途中で切れたら、失敗を返す。 */
  async write(
    props: Readonly<{
      attachment: AttachmentEntity
      storage: Storage
      content: ReadableStream<Uint8Array>
    }>,
  ): Promise<string | Error> {
    const cipher = await this.cipher(props.attachment, props.storage)

    if (cipher instanceof Error) {
      return cipher
    }

    const stored = new FixedLengthStream(cipher.storedByteSize)

    const storing = new AttachmentObjectAdapter(this.c).put(
      props.storage,
      props.attachment.objectKey,
      stored.readable,
    )

    const sealing = this.seal({
      cipher,
      byteSize: props.attachment.byteSize,
      content: props.content,
      stored: stored.writable,
    })

    // 保存先が受け取らなくなると暗号化は進まないので、先に終わった方の失敗を返す。
    const first = await Promise.race([storing, sealing])

    if (first instanceof Error) {
      return first
    }

    const failed = await storing

    return failed instanceof Error ? failed : await sealing
  }

  /** 範囲の内容を流れで返す。最初のかたまりが壊れていれば返し始めずに断り、後で壊れていれば流れを失敗させる。 */
  async read(
    props: Readonly<{
      attachment: AttachmentEntity
      storage: Storage
      range: AttachmentRangeValue
    }>,
  ): Promise<ReadableStream<AttachmentBytes> | Error> {
    const cipher = await this.cipher(props.attachment, props.storage)

    if (cipher instanceof Error) {
      return cipher
    }

    const first = cipher.indexAt(props.range.offset)
    const last = cipher.indexAt(props.range.offset + props.range.length - 1)

    const object = await new AttachmentObjectAdapter(this.c).get(
      props.storage,
      props.attachment.objectKey,
      {
        offset: first * cipher.storedChunkByteSize,
        length: (last - first + 1) * cipher.storedChunkByteSize,
      },
    )

    if (object instanceof Error) {
      return object
    }

    if (object.size !== cipher.storedByteSize) {
      return this.mismatch()
    }

    const chunks = this.open({
      cipher,
      first,
      last,
      range: props.range,
      stored: object.body,
      plaintextSha256: props.attachment.plaintextSha256,
    })

    try {
      return this.toStream(await chunks.next(), chunks)
    } catch (cause) {
      return this.toError(cause)
    }
  }

  /** 添付の行の鍵と形で、本体を開閉する部品を作る。 */
  private async cipher(
    attachment: AttachmentEntity,
    storage: Storage,
  ): Promise<AttachmentChunkCipherValue | Error> {
    if (attachment.wrappedDek === null || attachment.wrappedDekIv === null) {
      return new SystemAttachmentError("not_found", "attachment_erased", "この添付は消去済みです")
    }

    const registry = AttachmentKekRegistryValue.fromEnv(storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const kek = registry.resolve(attachment.kekVersion)

    if (kek instanceof Error) {
      return kek
    }

    const key = await kek.unwrap({
      wrappedDek: attachment.wrappedDek,
      wrappedDekIv: attachment.wrappedDekIv,
    })

    return key instanceof Error
      ? key
      : new AttachmentChunkCipherValue({
          key,
          attachmentId: attachment.id,
          byteSize: attachment.byteSize,
          contentIv: attachment.contentIv,
        })
  }

  /** 届いた本体を、かたまりごとに暗号化して保存先へ渡し、平文の SHA-256 を返す。 */
  private async seal(
    props: Readonly<{
      cipher: AttachmentChunkCipherValue
      byteSize: number
      content: ReadableStream<Uint8Array>
      stored: WritableStream<Uint8Array>
    }>,
  ): Promise<string | SystemAttachmentError> {
    const digest = new crypto.DigestStream("SHA-256")
    const hasher = digest.getWriter()
    const writer = props.stored.getWriter()
    let index = 0
    let received = 0

    try {
      for await (const chunk of this.receive(props.content, props.cipher.chunkByteSize)) {
        received += chunk.byteLength

        if (received > props.byteSize) {
          break
        }

        await hasher.write(chunk)

        for (const part of await props.cipher.seal(index, chunk)) {
          await writer.write(part)
          this.release(part)
        }

        index += 1
      }

      if (received !== props.byteSize) {
        throw this.sizeMismatch()
      }

      await writer.close()
      await hasher.close()

      return this.toHex(await digest.digest)
    } catch (cause) {
      const failure =
        cause instanceof SystemAttachmentError
          ? cause
          : new SystemAttachmentError(
              "unexpected",
              "attachment_store_failed",
              "添付の保存に失敗しました",
              { cause },
            )

      writer.abort(failure).catch(() => undefined)

      return failure
    }
  }

  /** 届く本体を切り分ける。途中で読めなくなるのは送る側の中断なので、保存の失敗ではなく、届いた量の不足として断る。 */
  private async *receive(
    content: ReadableStream<Uint8Array>,
    byteSize: number,
  ): AsyncGenerator<AttachmentBytes, void> {
    try {
      yield* this.split(content, byteSize)
    } catch (cause) {
      throw this.sizeMismatch(cause)
    }
  }

  /** 保存した形を、順に開いて範囲の分だけ渡す。全部を返す時は、最後のかたまりを渡す前に SHA-256 も照らす。 */
  private async *open(
    props: Readonly<{
      cipher: AttachmentChunkCipherValue
      first: number
      last: number
      range: AttachmentRangeValue
      stored: ReadableStream<Uint8Array>
      plaintextSha256: string
    }>,
  ): AsyncGenerator<AttachmentBytes, void> {
    const digest = new crypto.DigestStream("SHA-256")
    const hasher = digest.getWriter()
    let index = props.first

    for await (const stored of this.split(props.stored, props.cipher.storedChunkByteSize)) {
      const chunk = await props.cipher.open(index, stored)

      if (chunk instanceof Error) {
        throw chunk
      }

      // 前の形は本体の全部が一つなので、返し終えるまで暗号文も持つと、二つ分がメモリに残る。
      if (index === props.last) {
        this.release(stored)
      }

      if (props.range.length === props.range.byteSize) {
        await hasher.write(chunk)

        if (index === props.last) {
          await hasher.close()

          if (this.toHex(await digest.digest) !== props.plaintextSha256) {
            throw this.mismatch()
          }
        }
      }

      const start = index * props.cipher.chunkByteSize

      yield chunk.subarray(
        Math.max(0, props.range.offset - start),
        props.range.offset + props.range.length - start,
      )

      if (index === props.last) {
        return
      }

      index += 1
    }

    throw this.mismatch()
  }

  /** バイトの流れを、決まった大きさに切り直す。最後の一つは短い。渡した列は、次を求めるまでの間だけ使える。 */
  private async *split(
    source: ReadableStream<Uint8Array>,
    byteSize: number,
  ): AsyncGenerator<AttachmentBytes, void> {
    const reader = source.getReader({ mode: "byob" })

    try {
      let next = await reader.readAtLeast(byteSize, new Uint8Array(byteSize))

      while (!next.done) {
        yield next.value
        next = await reader.readAtLeast(byteSize, new Uint8Array(next.value.buffer))
      }
    } finally {
      await reader.cancel()
    }
  }

  /**
   * 渡し終えた列を、ごみ集めを待たずに手放す。待つと、数十MBがたまるまで片付かない。手放す操作はES2024からなので、ある時だけ使う。
   */
  private release(bytes: AttachmentBytes): void {
    if ("transfer" in bytes.buffer && typeof bytes.buffer.transfer === "function") {
      bytes.buffer.transfer(0)
    }
  }

  /** 求められた分だけ進める流れにする。`head` は、返し始める前に開いた最初のかたまり。 */
  private toStream(
    head: IteratorResult<AttachmentBytes, void>,
    chunks: AsyncGenerator<AttachmentBytes, void>,
  ): ReadableStream<AttachmentBytes> {
    return new ReadableStream<AttachmentBytes>(
      {
        start: (controller) => {
          if (!head.done) {
            controller.enqueue(head.value)
          }
        },
        pull: async (controller) => {
          try {
            const next = await chunks.next()

            if (next.done) {
              controller.close()
            } else {
              controller.enqueue(next.value)
            }
          } catch (cause) {
            controller.error(this.toError(cause))
          }
        },
        cancel: async () => {
          await chunks.return()
        },
      },
      { highWaterMark: 0 },
    )
  }

  private toHex(digest: ArrayBuffer): string {
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  }

  private toError(cause: unknown): SystemAttachmentError {
    return cause instanceof SystemAttachmentError
      ? cause
      : new SystemAttachmentError(
          "unexpected",
          "attachment_read_failed",
          "添付の取得に失敗しました",
          { cause },
        )
  }

  private sizeMismatch(cause?: unknown): SystemAttachmentError {
    return new SystemAttachmentError(
      "validation",
      "attachment_byte_size_mismatch",
      "届いた本体の大きさが、申告された大きさと違います",
      { cause },
    )
  }

  private mismatch(): SystemAttachmentError {
    return new SystemAttachmentError(
      "unprocessable",
      "attachment_integrity_mismatch",
      "添付の内容がメタデータと一致しません",
    )
  }
}
