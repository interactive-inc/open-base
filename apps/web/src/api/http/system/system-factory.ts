import { createFactory } from "hono/factory"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"

export const systemFactory = createFactory<SystemHonoEnv>()
