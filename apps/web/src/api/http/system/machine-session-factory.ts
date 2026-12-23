import { createFactory } from "hono/factory"

type MachineSessionEnvironment = Readonly<{
  Bindings: Readonly<{
    DB?: D1Database
    JWT_SECRET?: string
    NOW?: string | number
  }>
}>

/** 機械credentialを短命なaccess tokenに替える、認証前の入口に使う。 */
export const machineSessionFactory = createFactory<MachineSessionEnvironment>()
