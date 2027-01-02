import { z } from "zod"
import { AuditCheckpointValue } from "@open-base/core/collection/collection/domain/values/audit-checkpoint.value"

const input = z.strictObject({
  previous: z.string().regex(/^[a-f0-9]{64}$/),
  envelope: z.string().min(1),
})
const entry = input.extend({
  receipt: z.strictObject({ sequence: z.number(), digest: z.string(), signature: z.string() }),
})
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
    const stored = entry.parse(JSON.parse(item))
    const receipt = new AuditCheckpointValue(stored.receipt)
    if (
      receipt.sequence !== id ||
      (await AuditCheckpointValue.digestOf(id, stored.previous, stored.envelope)) !== receipt.digest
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
  const before = sequence === 1 ? null : ((await read(sequence - 1)) ?? undefined)
  if (before === undefined || previous !== AuditCheckpointValue.digestBefore(before)) {
    return new Response(null, { status: 409 })
  }
  const digest = await AuditCheckpointValue.digestOf(sequence, previous, envelope)
  const receipt = await AuditCheckpointValue.sign(sequence, digest, key)
  if (await store.create(String(sequence), JSON.stringify({ previous, envelope, receipt }))) {
    return Response.json(receipt)
  }
  const existing = await read(sequence)
  return existing?.digest === digest ? Response.json(existing) : new Response(null, { status: 409 })
}
