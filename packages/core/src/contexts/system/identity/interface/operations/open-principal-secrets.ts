import { SystemPrincipalSecretService } from "@/contexts/system/identity/lib/auth/system-principal-secret-service"

export type PrincipalSecretsPort = Pick<
  SystemPrincipalSecretService,
  "hashRawSecret" | "generateRawSecret"
>

export function openPrincipalSecrets(
  ...args: ConstructorParameters<typeof SystemPrincipalSecretService>
): PrincipalSecretsPort {
  const target = new SystemPrincipalSecretService(...args)
  return Object.freeze({
    hashRawSecret: target.hashRawSecret.bind(target),
    generateRawSecret: target.generateRawSecret.bind(target),
  })
}
