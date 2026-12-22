import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"

export type PrincipalSecretsPort = Readonly<{
  readonly hashRawSecret: SystemPrincipalSecretService["hashRawSecret"]
  readonly generateRawSecret: SystemPrincipalSecretService["generateRawSecret"]
}>

export const OpenPrincipalSecrets: new () => PrincipalSecretsPort = SystemPrincipalSecretService
