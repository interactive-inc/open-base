import { expect, test } from "vitest"
import { serveTestHttp } from "../test-http"
import { createS3AttachmentObjectStorage } from "./attachment-object-storage"

test("添付の一覧は継続位置を保持し、保存したバイト列をそのまま取り出せる", async () => {
  let stored = new Uint8Array()
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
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
    },
  })
  try {
    const storage = createS3AttachmentObjectStorage({
      endpoint: server.url.origin,
      region: "auto",
      bucket: "example",
      accessKeyId: "example",
      secretAccessKey: "example",
    })
    expect(await storage.list({ prefix: "att/", continuationToken: "previous" })).toEqual({
      objects: [{ key: "att/example", lastModified: null }],
      nextContinuationToken: "next",
    })
    const bytes = new Uint8Array([0, 1, 255])
    await storage.write("att/example", bytes)
    expect(await storage.read("att/example")).toEqual(bytes)
  } finally {
    await server.stop()
  }
})
