import { createHash } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { buffer } from "node:stream/consumers"
import { Readable } from "node:stream"
import { expect, onTestFinished, test } from "vitest"
import { serveTestHttp } from "../test-http"
import { createS3AttachmentObjectStorage } from "./attachment-object-storage"

const mebibyte = 1024 * 1024

async function connect(answer: (request: Request, url: URL) => Response | Promise<Response>) {
  const server = await serveTestHttp({
    port: 0,
    fetch: (request) => answer(request, new URL(request.url)),
  })
  onTestFinished(() => server.stop())

  return createS3AttachmentObjectStorage({
    endpoint: server.url.origin,
    region: "auto",
    bucket: "example",
    accessKeyId: "example",
    secretAccessKey: "example",
  })
}

/** `att/source` を読ませ、`att/copy` を部品で受け取る置き場。部品は、完了を受けた時だけ一つのobjectにする。 */
async function connectParts(
  source: () => ReadableStream<Uint8Array>,
  receive: (partNumber: number) => Response | null | Promise<Response | null> = () => null,
) {
  const parts = new Map<number, Uint8Array>()
  const state = { copied: null as string | null, discarded: false }
  const storage = await connect(async (request, url) => {
    if (request.method === "GET") {
      return new Response(source())
    }
    if (request.method === "DELETE") {
      state.discarded = true

      return new Response(null, { status: 204 })
    }
    if (request.method === "PUT") {
      const partNumber = Number(url.searchParams.get("partNumber"))
      const body = new Uint8Array(await request.arrayBuffer())
      const refused = await receive(partNumber)
      if (refused) {
        return refused
      }
      parts.set(partNumber, body)

      return new Response(null, { headers: { etag: `"${partNumber}"` } })
    }
    if (url.searchParams.has("uploads")) {
      return new Response(
        "<InitiateMultipartUploadResult><UploadId>upload</UploadId></InitiateMultipartUploadResult>",
      )
    }
    const hash = createHash("sha256")
    for (const [, part] of [...parts].sort(([left], [right]) => left - right)) {
      hash.update(part)
    }
    state.copied = hash.digest("hex")

    return new Response(
      '<CompleteMultipartUploadResult><ETag>"copy"</ETag></CompleteMultipartUploadResult>',
    )
  })

  return { state, copy: async () => storage.write("att/copy", await storage.read("att/source")) }
}

/** 1MiBずつ、求められた分だけ作る本体。`end` を渡すと、そこで切れる。 */
function createSource(mebibytes: number, end = Number.POSITIVE_INFINITY) {
  const hash = createHash("sha256")
  const produced = { mebibytes: 0 }
  const stream = () =>
    new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (produced.mebibytes === end) {
            controller.error(new Error("cut"))

            return
          }
          if (produced.mebibytes === mebibytes) {
            controller.close()

            return
          }
          const chunk = new Uint8Array(mebibyte).fill(produced.mebibytes)
          produced.mebibytes += 1
          hash.update(chunk)
          controller.enqueue(chunk)
        },
      },
      { highWaterMark: 0 },
    )

  return { stream, produced, digest: () => hash.digest("hex") }
}

test("添付の一覧は継続位置を保持し、保存したバイト列をそのまま取り出せる", async () => {
  let stored = new Uint8Array()
  const storage = await connect(async (request, url) => {
    if (url.searchParams.has("list-type")) {
      if (
        url.searchParams.get("prefix") !== "att/" ||
        url.searchParams.get("continuation-token") !== "previous"
      ) {
        return new Response(null, { status: 400 })
      }

      return new Response(
        "<ListBucketResult><Contents><Key>att/example</Key></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken></ListBucketResult>",
      )
    }
    if (url.pathname !== "/example/att/example") {
      return new Response(null, { status: 404 })
    }
    if (request.method === "PUT") {
      stored = new Uint8Array(await request.arrayBuffer())

      return new Response(null)
    }

    return new Response(stored)
  })

  expect(await storage.list({ prefix: "att/", continuationToken: "previous" })).toEqual({
    objects: [{ key: "att/example", lastModified: null }],
    nextContinuationToken: "next",
  })
  const bytes = Buffer.from([0, 1, 255])
  await storage.write("att/example", Readable.from([bytes]))
  expect(await buffer(await storage.read("att/example"))).toEqual(bytes)
})

test("大きい本体は、送っている分だけを読みながら写す", async () => {
  const source = createSource(48)
  const held = Promise.withResolvers<null>()
  const waiting = { parts: 0 }
  const storage = await connectParts(source.stream, () => {
    waiting.parts += 1

    return held.promise
  })
  onTestFinished(() => held.resolve(null))
  const copied = storage.copy()

  await expect.poll(() => waiting.parts).toBe(4)
  await sleep(100)
  expect(source.produced.mebibytes).toBeLessThan(32)

  held.resolve(null)
  await copied
  expect(source.produced.mebibytes).toBe(48)
  expect(storage.state).toEqual({ copied: source.digest(), discarded: false })
})

test("写す元が途中で切れたら、送った部品を捨て、objectを作らない", async () => {
  const storage = await connectParts(createSource(48, 12).stream)

  await expect(storage.copy()).rejects.toThrow()
  expect(storage.state).toEqual({ copied: null, discarded: true })
})

test("一度断られた部品は、その部品だけを送り直す", async () => {
  const source = createSource(12)
  const received: number[] = []
  const storage = await connectParts(source.stream, (partNumber) => {
    const isRefused = partNumber === 2 && !received.includes(partNumber)
    received.push(partNumber)

    return isRefused ? new Response(null, { status: 503 }) : null
  })

  await storage.copy()
  expect(received.toSorted((left, right) => left - right)).toEqual([1, 2, 2, 3])
  expect(storage.state).toEqual({ copied: source.digest(), discarded: false })
})
