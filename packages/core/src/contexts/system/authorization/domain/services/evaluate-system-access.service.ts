type SystemAuthorityEvidence = Readonly<{
  context: string
  kind: string
  id: string
  version: string
}>

type PermissionCheck = Readonly<{
  permissionKeys: ReadonlySet<string>
  scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
  requiredPermission: string
  resourceScope: string | null
}>

type SystemAccessPolicyInput = PermissionCheck &
  Readonly<{
    field: string | null
    allowedFields: ReadonlySet<string> | null
    purpose: string | null
    allowedPurposes: ReadonlySet<string> | null
    validFrom: Date | null
    validUntil: Date | null
    evaluatedAt: Date
    authorityEvidence: SystemAuthorityEvidence | null
    authorityRequired: boolean
    separationOfDutiesSatisfied: boolean
  }>

type SystemAccessPolicyReason =
  | "allowed"
  | "authority_required"
  | "field_denied"
  | "invalid_context"
  | "outside_validity"
  | "permission_denied"
  | "purpose_denied"
  | "scope_denied"
  | "separation_of_duties_denied"

type SystemAccessPolicyDecision = Readonly<{
  allowed: boolean
  reason: SystemAccessPolicyReason
  authorityEvidence: SystemAuthorityEvidence | null
}>

export class EvaluateSystemAccessService {
  private decision(
    allowed: boolean,
    reason: SystemAccessPolicyReason,
    authorityEvidence: SystemAuthorityEvidence | null,
  ): SystemAccessPolicyDecision {
    return Object.freeze({ allowed, reason, authorityEvidence })
  }

  /** 対象を指定しないときは、いずれかの対象に権限があるかを調べる。全体への付与には変えない。 */
  permissionDecision(input: PermissionCheck): "allowed" | "permission_denied" | "scope_denied" {
    if (
      input.permissionKeys.has("system:admin") ||
      input.permissionKeys.has(input.requiredPermission) ||
      (input.resourceScope !== null &&
        input.scopedPermissionKeys.get(input.resourceScope)?.has(input.requiredPermission))
    ) {
      return "allowed"
    }

    for (const permissions of input.scopedPermissionKeys.values()) {
      if (permissions.has(input.requiredPermission)) {
        return input.resourceScope === null ? "allowed" : "scope_denied"
      }
    }

    return "permission_denied"
  }

  /** 技術権限・scope・条件・authority evidenceを一つのfail-closed判定へ統合する。 */
  evaluate(input: SystemAccessPolicyInput): SystemAccessPolicyDecision {
    const evaluatedAt = input.evaluatedAt.getTime()
    const validFrom = input.validFrom?.getTime() ?? null
    const validUntil = input.validUntil?.getTime() ?? null

    if (!Number.isSafeInteger(evaluatedAt)) {
      return this.decision(false, "invalid_context", null)
    }

    const permission = this.permissionDecision(input)

    if (permission !== "allowed") {
      return this.decision(false, permission, null)
    }

    if (
      input.field !== null &&
      input.allowedFields !== null &&
      !input.allowedFields.has(input.field)
    ) {
      return this.decision(false, "field_denied", null)
    }

    if (
      input.purpose !== null &&
      input.allowedPurposes !== null &&
      !input.allowedPurposes.has(input.purpose)
    ) {
      return this.decision(false, "purpose_denied", null)
    }

    if (
      (validFrom !== null && (!Number.isSafeInteger(validFrom) || evaluatedAt < validFrom)) ||
      (validUntil !== null && (!Number.isSafeInteger(validUntil) || evaluatedAt >= validUntil))
    ) {
      return this.decision(false, "outside_validity", null)
    }

    if (!input.separationOfDutiesSatisfied) {
      return this.decision(false, "separation_of_duties_denied", null)
    }

    if (input.authorityRequired && input.authorityEvidence === null) {
      return this.decision(false, "authority_required", null)
    }

    return this.decision(true, "allowed", input.authorityEvidence)
  }
}
