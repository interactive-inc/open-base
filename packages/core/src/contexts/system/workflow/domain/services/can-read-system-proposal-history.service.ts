import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"

export class CanReadSystemProposalHistoryService {
  /** 提案の履歴は明示的な閲覧権限と申請・判断の関係から開示する。 */
  allows(
    input: Readonly<{
      permissionKeys: ReadonlySet<string>
      accountId: string
      createdByAccountId: string
      attestations: ReadonlyArray<
        Readonly<{ actorAccountId: string; representedAccountId: string }>
      >
    }>,
  ): boolean {
    if (!input.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ.key)) {
      return false
    }

    if (input.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ_ALL.key)) {
      return true
    }

    if (input.accountId === input.createdByAccountId) {
      return true
    }

    return input.attestations.some(
      (attestation) =>
        attestation.actorAccountId === input.accountId ||
        attestation.representedAccountId === input.accountId,
    )
  }
}
