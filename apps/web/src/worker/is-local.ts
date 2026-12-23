import type { Environment } from "@/worker/environment"

export function isLocal(env: Environment) {
  return (
    env.ACCESS_MODE === "local" &&
    ["https://base.localhost", "http://127.0.0.1:18787", "http://localhost:18787"].includes(
      env.API_ORIGIN ?? "",
    )
  )
}
