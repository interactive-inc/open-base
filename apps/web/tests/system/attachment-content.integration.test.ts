import { createHash } from "node:crypto"
import { createContext } from "@open-base/core/lib/database/create-context"
import { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import { AttachmentContentValue } from "@open-base/core/attachment/attachment/domain/values/attachment-content.value"
import { AttachmentKekRegistryValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentRangeValue } from "@open-base/core/attachment/attachment/domain/values/attachment-range.value"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { wholeEncryptedAttachment } from "@tests/system/whole-encrypted-attachment.test-support"
import { describe, expect, test } from "vitest"

const mebibyte = 1024 * 1024
/** 保存した形の、かたまり一つの大きさ。 */
const storedChunk = mebibyte + 28
const now = new Date("2026-08-20T09:00:00.000Z")
const adapter = new AttachmentContentAdapter(createContext({} as D1Database))

function storageOf(bucket: SystemAttachmentTestBucket) {
  return {
    env: {
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
    },
  }
}

/** どのかたまりも違う内容になる本体。 */
function bytesOf(byteSize: number, seed = 0): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(byteSize)

  for (let index = 0; index < byteSize; index += 1) {
    bytes[index] = index * 31 + (index >> 10) + seed
  }

  return bytes
}

/** 大きな本体を一つずつ比べると遅いので、ハッシュで比べる。 */
function digestOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

/** 本体を、かたまりとずれた大きさで少しずつ届ける。`failAt` を過ぎたら途中で失敗する。 */
function piecesOf(content: Uint8Array<ArrayBuffer>, failAt = Number.POSITIVE_INFINITY) {
  let sent = 0

  return new ReadableStream({
    type: "bytes",
    pull(controller) {
      if (sent >= failAt) {
        controller.error(new Error("connection lost"))
      } else if (sent >= content.byteLength) {
        controller.close()
        controller.byobRequest?.respond(0)
      } else {
        controller.enqueue(content.slice(sent, sent + 300_001))
        sent += 300_001
      }
    },
  })
}

async function reserve(byteSize: number) {
  const registry = AttachmentKekRegistryValue.fromEnv(createSystemAttachmentTestKekEnvironment(1))
  const content = AttachmentContentValue.create({
    contentType: "application/pdf",
    byteSize,
    fileName: "evidence.pdf",
  })

  if (registry instanceof Error || content instanceof Error) {
    throw new Error("fixture is incomplete")
  }

  return AttachmentEntity.reserve({
    id: crypto.randomUUID(),
    ownerAccountId: crypto.randomUUID(),
    content,
    key: await registry.current().issue(),
    scanState: "unscanned",
    at: now,
  })
}

/** 本体を書き、確定した添付を返す。`reserved` を渡すと、同じ鍵と識別子で書く。 */
async function store(
  bucket: SystemAttachmentTestBucket,
  content: Uint8Array<ArrayBuffer>,
  reserved?: AttachmentEntity,
) {
  const attachment = reserved ?? (await reserve(content.byteLength))
  const sha256 = await adapter.write({
    attachment,
    storage: storageOf(bucket),
    content: piecesOf(content),
  })

  if (sha256 instanceof Error) {
    throw sha256
  }

  return attachment.completeUpload(sha256)
}

function rangeOf(attachment: AttachmentEntity, requested?: string) {
  const range = AttachmentRangeValue.create({ requested, byteSize: attachment.byteSize })

  if (range instanceof Error) {
    throw range
  }

  return range
}

function read(bucket: SystemAttachmentTestBucket, attachment: AttachmentEntity, range?: string) {
  return adapter.read({
    attachment,
    storage: storageOf(bucket),
    range: rangeOf(attachment, range),
  })
}

async function readAll(
  bucket: SystemAttachmentTestBucket,
  attachment: AttachmentEntity,
  range?: string,
) {
  const content = await read(bucket, attachment, range)

  if (content instanceof Error) {
    throw content
  }

  return new Uint8Array(await new Response(content).arrayBuffer())
}

function storedOf(bucket: SystemAttachmentTestBucket, attachment: AttachmentEntity) {
  const stored = bucket.storedBytes(attachment.objectKey)

  if (stored === null) {
    throw new Error("本体が無い")
  }

  return new Uint8Array(stored)
}

function join(...parts: ReadonlyArray<Uint8Array>): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.concat(parts))
}

describe("預けて取り出す", () => {
  test.each([1, mebibyte - 1, mebibyte, mebibyte + 1, 2 * mebibyte + 300_000])(
    "%iバイトの本体を、暗号文だけを置いて預かり、同じ内容で返す",
    async (byteSize) => {
      const bucket = new SystemAttachmentTestBucket()
      const content = bytesOf(byteSize)
      const attachment = await store(bucket, content)

      expect(attachment.plaintextSha256).toBe(digestOf(content))
      expect(storedOf(bucket, attachment).byteLength).toBe(
        byteSize + Math.ceil(byteSize / mebibyte) * 28,
      )
      expect(digestOf(await readAll(bucket, attachment))).toBe(digestOf(content))
    },
  )

  test("同じ内容を2回預けても、暗号文は同じにならない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const content = bytesOf(1000)
    const first = storedOf(bucket, await store(bucket, content))
    const second = storedOf(bucket, await store(bucket, content))

    expect(first).not.toEqual(second)
  })

  test("取り出す側が読むまで、先のかたまりを保存先から取り寄せない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, bytesOf(8 * mebibyte))
    const stored = storedOf(bucket, attachment)
    let sent = 0

    bucket.get = async () => ({
      size: stored.byteLength,
      body: new ReadableStream({
        type: "bytes",
        pull(controller) {
          if (sent >= stored.byteLength) {
            controller.close()
            controller.byobRequest?.respond(0)
          } else {
            controller.enqueue(stored.slice(sent, sent + 65_536))
            sent += 65_536
          }
        },
      }),
    })

    expect(await read(bucket, attachment)).toBeInstanceOf(ReadableStream)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(sent).toBeLessThanOrEqual(storedChunk + 65_536)
  })

  test("保存先が受け取るまで、先の本体を読み進めない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    let received = 0

    // 受け取らないまま待たせる保存先。
    bucket.put = () => new Promise(() => undefined)
    void adapter.write({
      attachment: await reserve(100 * mebibyte),
      storage: storageOf(bucket),
      content: new ReadableStream({
        type: "bytes",
        pull(controller) {
          received += mebibyte
          controller.enqueue(new Uint8Array(mebibyte))
        },
      }),
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(received).toBeLessThanOrEqual(5 * mebibyte)
  })
})

describe("途中から読む", () => {
  test.each([
    ["bytes=0-9", 0, 1],
    [`bytes=${mebibyte - 5}-${mebibyte + 4}`, 0, 2],
    [`bytes=${mebibyte}-${mebibyte}`, 1, 1],
    ["bytes=-7", 2, 1],
    [`bytes=${mebibyte + 1}-`, 1, 2],
    ["bytes=0-", 0, 3],
  ])("%s は、その範囲を含むかたまりだけを読む", async (requested, first, count) => {
    const bucket = new SystemAttachmentTestBucket()
    const content = bytesOf(2 * mebibyte + 300_000)
    const attachment = await store(bucket, content)
    const get = bucket.get.bind(bucket)
    const requests: unknown[] = []

    bucket.get = (key, options) => {
      requests.push(options?.range)

      return get(key, options)
    }

    const range = rangeOf(attachment, requested)

    expect(digestOf(await readAll(bucket, attachment, requested))).toBe(
      digestOf(content.subarray(range.offset, range.offset + range.length)),
    )
    expect(requests).toEqual([{ offset: first * storedChunk, length: count * storedChunk }])
  })
})

describe("届いた量が申告と違う", () => {
  test.each([
    ["1バイト足りない", 2 * mebibyte + 1, 2 * mebibyte],
    ["かたまりの境目で切れた", 3 * mebibyte, 2 * mebibyte],
    ["1バイト多い", 2 * mebibyte, 2 * mebibyte + 1],
    ["かたまり1つ多い", 2 * mebibyte, 3 * mebibyte],
    ["申告より大きい、小さい本体", 3, 4],
    ["何も届かない", 3, 0],
  ])("%s本体を断る", async (_name, declared, sent) => {
    expect(
      await adapter.write({
        attachment: await reserve(declared),
        storage: storageOf(new SystemAttachmentTestBucket()),
        content: piecesOf(bytesOf(sent)),
      }),
    ).toMatchObject({ kind: "validation", code: "attachment_byte_size_mismatch" })
  })

  test.each(["停止", "拒否"])(
    "申告量を超えたら、取消が%sしても完了を待たずに読取を解放する",
    async (failure) => {
      let cancelled = false
      const source = new ReadableStream({
        type: "bytes",
        pull(controller) {
          controller.enqueue(new Uint8Array(mebibyte))
        },
        cancel() {
          cancelled = true
          if (failure === "拒否") {
            return Promise.reject(new Error("cancellation refused"))
          }
          return new Promise<void>(() => {})
        },
      })
      expect(
        await adapter.write({
          attachment: await reserve(1),
          storage: storageOf(new SystemAttachmentTestBucket()),
          content: source,
        }),
      ).toMatchObject({ code: "attachment_byte_size_mismatch" })
      expect(cancelled).toBe(true)
      expect(source.locked).toBe(false)
    },
    5000,
  )

  test("届く途中で切れた本体を残さない", async () => {
    const bucket = new SystemAttachmentTestBucket()

    expect(
      await adapter.write({
        attachment: await reserve(3 * mebibyte),
        storage: storageOf(bucket),
        content: piecesOf(bytesOf(3 * mebibyte), 2 * mebibyte),
      }),
    ).toMatchObject({
      kind: "validation",
      code: "attachment_byte_size_mismatch",
      cause: { message: "connection lost" },
    })
    expect(bucket.size()).toBe(0)
  })

  test("保存先が本体を受け取らずに断っても、待ち続けずに失敗を返す", async () => {
    const attachment = await reserve(3 * mebibyte)

    for (const [put, code] of [
      [async () => null, "attachment_object_exists"],
      [() => Promise.reject(new Error("storage down")), "attachment_store_failed"],
    ] as const) {
      const bucket = new SystemAttachmentTestBucket()
      bucket.put = put

      expect(
        await adapter.write({
          attachment,
          storage: storageOf(bucket),
          content: piecesOf(bytesOf(3 * mebibyte)),
        }),
      ).toMatchObject({ code })
    }
  })
})

describe("保存した後に変わった本体", () => {
  const content = bytesOf(3 * mebibyte)
  const chunkOf = (stored: Uint8Array, index: number) =>
    stored.subarray(index * storedChunk, (index + 1) * storedChunk)

  test("最初のかたまりが壊れていれば、返し始めずに断る", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, content)
    const stored = storedOf(bucket, attachment)
    stored[100] = (stored[100] ?? 0) ^ 1
    await bucket.put(attachment.objectKey, stored)

    expect(await read(bucket, attachment)).toMatchObject({ code: "attachment_decrypt_failed" })
    // 壊れていない範囲は読める。
    expect(digestOf(await readAll(bucket, attachment, `bytes=${mebibyte}-`))).toBe(
      digestOf(content.subarray(mebibyte)),
    )
  })

  test("後のかたまりが壊れていれば、壊れた内容を渡さずに途中で失敗させる", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, content)
    const stored = storedOf(bucket, attachment)
    const at = 2 * storedChunk + 100
    stored[at] = (stored[at] ?? 0) ^ 1
    await bucket.put(attachment.objectKey, stored)

    const stream = await read(bucket, attachment)

    if (stream instanceof Error) {
      throw stream
    }

    const reader = stream.getReader()
    const received: Uint8Array[] = []
    const failure = await (async () => {
      for (;;) {
        const next = await reader.read()

        if (next.done) {
          return null
        }

        received.push(next.value)
      }
    })().catch((cause: unknown) => cause)

    expect(failure).toMatchObject({ code: "attachment_decrypt_failed" })
    expect(digestOf(join(...received))).toBe(digestOf(content.subarray(0, 2 * mebibyte)))
  })

  test("入れ替えた順番、切り詰め、付け足し、ほかの添付の本体を断る", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, content)
    const stored = storedOf(bucket, attachment)
    const another = storedOf(bucket, await store(bucket, bytesOf(3 * mebibyte, 7)))

    for (const [changed, code] of [
      [
        join(chunkOf(stored, 1), chunkOf(stored, 0), chunkOf(stored, 2)),
        "attachment_decrypt_failed",
      ],
      [stored.slice(0, 2 * storedChunk), "attachment_integrity_mismatch"],
      [stored.slice(0, -1), "attachment_integrity_mismatch"],
      [join(stored, chunkOf(stored, 0)), "attachment_integrity_mismatch"],
      [another, "attachment_decrypt_failed"],
    ] as const) {
      await bucket.put(attachment.objectKey, changed)

      expect(await read(bucket, attachment)).toMatchObject({ code })
    }

    // 後ろのかたまりだけを入れ替えるか差し替えても、そこで止まる。
    for (const changed of [
      join(chunkOf(stored, 0), chunkOf(stored, 2), chunkOf(stored, 1)),
      join(chunkOf(stored, 0), chunkOf(another, 1), chunkOf(stored, 2)),
    ]) {
      await bucket.put(attachment.objectKey, changed)

      await expect(readAll(bucket, attachment)).rejects.toMatchObject({
        code: "attachment_decrypt_failed",
      })
    }
  })

  test("行の大きさを、切り詰めた本体に合わせて書き換えても開かない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, content)
    await bucket.put(attachment.objectKey, storedOf(bucket, attachment).slice(0, 2 * storedChunk))

    expect(
      await read(bucket, new AttachmentEntity({ ...attachment, byteSize: 2 * mebibyte })),
    ).toMatchObject({ code: "attachment_decrypt_failed" })
  })

  test("保存先が途中までしか返さなければ、切り詰めた内容を全部として渡さない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, content)
    const stored = storedOf(bucket, attachment)
    bucket.get = async () => ({
      size: stored.byteLength,
      body: new Blob([stored.slice(0, 2 * storedChunk)]).stream(),
    })

    await expect(readAll(bucket, attachment)).rejects.toMatchObject({
      code: "attachment_integrity_mismatch",
    })
  })

  test("同じ鍵で書いた別の内容が混ざっていれば、全部を返す時に、最後のかたまりを渡さずに断る", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const other = new SystemAttachmentTestBucket()
    const reserved = await reserve(content.byteLength)
    const attachment = await store(bucket, content, reserved)
    const stored = storedOf(bucket, attachment)
    const mixed = storedOf(other, await store(other, bytesOf(3 * mebibyte, 7), reserved))
    await bucket.put(
      attachment.objectKey,
      join(chunkOf(stored, 0), chunkOf(mixed, 1), chunkOf(stored, 2)),
    )

    await expect(readAll(bucket, attachment)).rejects.toMatchObject({
      code: "attachment_integrity_mismatch",
    })
  })

  test("本体が無いか、鍵を破棄した添付は開かない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await store(bucket, bytesOf(10))

    expect(await read(bucket, attachment.erase(now))).toMatchObject({ code: "attachment_erased" })
    await bucket.delete(attachment.objectKey)
    expect(await read(bucket, attachment)).toMatchObject({ code: "attachment_object_missing" })
  })
})

describe("本体を丸ごと暗号化していた頃に預けた添付", () => {
  async function storeWhole(bucket: SystemAttachmentTestBucket) {
    const reserved = await reserve(wholeEncryptedAttachment.plaintext.byteLength)
    const attachment = new AttachmentEntity({
      ...reserved.completeUpload(wholeEncryptedAttachment.plaintextSha256),
      wrappedDek: wholeEncryptedAttachment.wrappedDek,
      wrappedDekIv: wholeEncryptedAttachment.wrappedDekIv,
      contentIv: wholeEncryptedAttachment.contentIv,
      kekVersion: wholeEncryptedAttachment.kekVersion,
    })
    await bucket.put(attachment.objectKey, wholeEncryptedAttachment.ciphertext)

    return attachment
  }

  test("全部も、途中からも読める", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await storeWhole(bucket)

    expect(await readAll(bucket, attachment)).toEqual(wholeEncryptedAttachment.plaintext)
    expect(await readAll(bucket, attachment, "bytes=3-8")).toEqual(
      wholeEncryptedAttachment.plaintext.slice(3, 9),
    )
  })

  test("壊れているか、記録したハッシュと違えば、返し始めずに断る", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const attachment = await storeWhole(bucket)

    expect(
      await read(bucket, new AttachmentEntity({ ...attachment, plaintextSha256: "0".repeat(64) })),
    ).toMatchObject({ code: "attachment_integrity_mismatch" })

    const changed = new Uint8Array(wholeEncryptedAttachment.ciphertext)
    changed[0] = (changed[0] ?? 0) ^ 1
    await bucket.put(attachment.objectKey, changed)

    expect(await read(bucket, attachment)).toMatchObject({ code: "attachment_decrypt_failed" })
  })
})
