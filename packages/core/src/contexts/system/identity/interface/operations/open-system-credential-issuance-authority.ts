import { SystemCredentialIssuanceAuthorityAdapter } from "@open-base/core/system/identity/infrastructure/adapters/identity/system-credential-issuance-authority.adapter"

export type SystemCredentialIssuanceAuthorityPort = Pick<
  SystemCredentialIssuanceAuthorityAdapter,
  "canIssue" | "prepare"
>

export function openSystemCredentialIssuanceAuthority(
  ...args: ConstructorParameters<typeof SystemCredentialIssuanceAuthorityAdapter>
): SystemCredentialIssuanceAuthorityPort {
  const target = new SystemCredentialIssuanceAuthorityAdapter(...args)
  return Object.freeze({
    canIssue: target.canIssue.bind(target),
    prepare: target.prepare.bind(target),
  })
}
