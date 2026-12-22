import type { Bindings } from "@/bindings"
import { openArchive } from "@/lib/collection/open-archive"

export async function flushArchive(env: Bindings) {
  const config = await openArchive(env)
  if (!config) {
    return
  }
  const { adapter, key, archive } = config
  await adapter.deliver(archive, key, 40)
  await adapter.guard(900000).all()
}
