import { z } from "zod"
import { auditCheckpoint } from "@open-base/core/app/collection/lib/audit-checkpoint"

const input = z.strictObject({
  previous: z.string().regex(/^[a-f0-9]{64}$/),
  envelope: z.string().min(1),
})
const entry = input.extend({ receipt: auditCheckpoint.checkpointSchema })
type Store = {
  get: (id: string) => Promise<string | null>
  create: (id: string, data: string) => Promise<boolean>
}

export async function receiveAudit(request: Request, store: Store, key: CryptoKey) {
  const path = new URL(request.url).pathname
  const sequence = Number(path.slice(1))
  if (!/^\/[1-9]\d*$/.test(path) || !Number.isSafeInteger(sequence)) {
    return new Response(null, { status: 400 })
  }
  async function read(id: number) {
    const item = await store.get(String(id))
    if (item === null) {
      return null
    }
    const { previous, envelope, receipt } = entry.parse(JSON.parse(item))
    if (
      receipt.sequence !== id ||
      (await auditCheckpoint.envelopeDigest(id, previous, envelope)) !== receipt.digest
    ) {
      throw new Error("Invalid archive entry")
    }
    return receipt
  }
  if (request.method === "GET") {
    const receipt = await read(sequence)
    return receipt ? Response.json(receipt) : new Response(null, { status: 404 })
  }
  if (request.method !== "PUT") {
    return new Response(null, { status: 405 })
  }
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return new Response(null, { status: 400 })
  }
  const { previous, envelope } = parsed.data
  if (
    previous !== (sequence === 1 ? auditCheckpoint.genesis : (await read(sequence - 1))?.digest)
  ) {
    return new Response(null, { status: 409 })
  }
  const digest = await auditCheckpoint.envelopeDigest(sequence, previous, envelope)
  const signature = auditCheckpoint.hex(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      auditCheckpoint.signedBytes(sequence, digest),
    ),
  )
  const receipt = { sequence, digest, signature }
  if (await store.create(String(sequence), JSON.stringify({ previous, envelope, receipt }))) {
    return Response.json(receipt)
  }
  const existing = await read(sequence)
  return existing?.digest === digest ? Response.json(existing) : new Response(null, { status: 409 })
}

// 独立した非公開の保管用 Worker。業務側には署名鍵と保管先の権限を渡さない。
export default {
  async fetch(request: Request, env: { ARCHIVE: R2Bucket; SIGNING_KEY: string }) {
    const key = await crypto.subtle.importKey(
      "jwk",
      JSON.parse(env.SIGNING_KEY),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    )
    return receiveAudit(
      request,
      {
        get: async (id) => (await env.ARCHIVE.get(id))?.text() ?? null,
        create: async (id, data) =>
          !!(await env.ARCHIVE.put(id, data, { onlyIf: { etagDoesNotMatch: "*" } })),
      },
      key,
    )
  },
}
