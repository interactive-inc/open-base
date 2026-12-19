import { DomainError } from "@open-base/core/lib/errors"

export const invalidAccountReasons = Object.freeze([
  "account_closed",
  "invalid_closed_state",
  "invalid_shape",
  "token_version_exhausted",
  "transition_before_last_update",
  "update_before_creation",
] as const)

export type InvalidAccountReason = (typeof invalidAccountReasons)[number]

export const invalidSessionReasons = Object.freeze([
  "authentication_after_creation",
  "expiration_not_after_creation",
  "expired",
  "invalid_clock",
  "invalid_rotation_successor",
  "invalid_shape",
  "not_yet_valid",
  "revocation_before_creation",
  "revocation_before_rotation",
  "revoked",
  "rotated",
  "rotation_at_or_after_expiration",
  "rotation_before_creation",
  "transition_before_last_update",
] as const)

export type InvalidSessionReason = (typeof invalidSessionReasons)[number]

export type SystemCapabilityActivationProblem = Readonly<{
  code:
    | "capability_not_implemented"
    | "duplicate_enabled_capability"
    | "duplicate_implemented_capability"
    | "invalid_activation_shape"
    | "missing_required_activation"
    | "missing_required_implementation"
    | "unknown_enabled_capability"
    | "unknown_implemented_capability"
  capability: string | null
}>

export const invalidIdentityBindingReasons = Object.freeze([
  "activation_before_creation",
  "invalid_shape",
  "revocation_before_activation",
  "revocation_before_creation",
  "revoked_identity_activation",
] as const)

export type InvalidIdentityBindingReason = (typeof invalidIdentityBindingReasons)[number]

export type InvalidSystemPasswordReason = "password_too_long" | "password_too_short"

export type InvalidSystemAccessTokenSecretReason = "missing" | "placeholder" | "too_short"

export type InvalidSystemPrincipalReason =
  | "invalid_shape"
  | "invalid_subject"
  | "invalid_transition"
  | "update_before_creation"
  | "update_before_last_update"

export type InvalidSystemTotpCredentialReason =
  | "invalid_shape"
  | "invalid_transition"
  | "update_before_creation"

export type InvalidSystemTotpLoginChallengeReason = "invalid_shape" | "expiry_before_creation"

export class InvalidAccountError extends DomainError {
  readonly code = "invalid_account" as const

  constructor(
    readonly reason: InvalidAccountReason,
    cause?: unknown,
  ) {
    super("invalid_account", { cause })
    this.name = "InvalidAccountError"
    Object.freeze(this)
  }
}

export class InvalidEmailError extends DomainError {
  readonly code = "invalid_email" as const

  constructor() {
    super("invalid_email")
    this.name = "InvalidEmailError"
    Object.freeze(this)
  }
}

export class InvalidIdentityBindingError extends DomainError {
  readonly code = "invalid_identity_binding" as const

  constructor(
    readonly reason: InvalidIdentityBindingReason,
    cause?: unknown,
  ) {
    super("invalid_identity_binding", { cause })
    this.name = "InvalidIdentityBindingError"
    Object.freeze(this)
  }
}

export class InvalidMcpRedirectUriConfigurationError extends DomainError {
  readonly code = "invalid_mcp_redirect_uri_configuration"

  constructor() {
    super("MCP redirect URI configuration is not canonical")
    this.name = "InvalidMcpRedirectUriConfigurationError"
  }
}

export class InvalidOidcClientRegistryError extends DomainError {
  readonly code = "invalid_oidc_client_registry"

  constructor() {
    super("OIDC client registry is not canonical")
    this.name = "InvalidOidcClientRegistryError"
  }
}

export class InvalidOidcIssuerError extends DomainError {
  readonly code = "invalid_oidc_issuer" as const

  constructor() {
    super("unknown_oidc_issuer")
    this.name = "InvalidOidcIssuerError"
    Object.freeze(this)
  }
}

export class InvalidSessionError extends DomainError {
  readonly code = "invalid_session" as const

  constructor(
    readonly reason: InvalidSessionReason,
    cause?: unknown,
  ) {
    super("invalid_session", { cause })
    this.name = "InvalidSessionError"
    Object.freeze(this)
  }
}

export class InvalidSystemAccessTokenSecretError extends DomainError {
  readonly code = "invalid_system_access_token_secret" as const

  constructor(readonly reason: InvalidSystemAccessTokenSecretReason) {
    super(reason)
    this.name = "InvalidSystemAccessTokenSecretError"
    Object.freeze(this)
  }
}

export class InvalidSystemCapabilityActivationError extends DomainError {
  readonly code = "invalid_system_capability_activation" as const
  readonly problems: ReadonlyArray<SystemCapabilityActivationProblem>

  constructor(problems: ReadonlyArray<SystemCapabilityActivationProblem>) {
    super("invalid_system_capability_activation")
    this.name = "InvalidSystemCapabilityActivationError"
    this.problems = Object.freeze(problems.map((problem) => Object.freeze({ ...problem })))
    Object.freeze(this)
  }
}

export class InvalidSystemCliIdentityRedirectUriError extends DomainError {
  readonly code = "invalid_system_cli_identity_redirect_uri" as const

  constructor() {
    super("invalid_system_cli_identity_redirect_uri")
    this.name = "InvalidSystemCliIdentityRedirectUriError"
    Object.freeze(this)
  }
}

export class InvalidSystemPasswordError extends DomainError {
  readonly code = "invalid_system_password" as const

  constructor(readonly reason: InvalidSystemPasswordReason) {
    super(reason)
    this.name = "InvalidSystemPasswordError"
    Object.freeze(this)
  }
}

export class InvalidSystemPrincipalError extends DomainError {
  readonly code = "invalid_system_principal" as const

  constructor(
    readonly reason: InvalidSystemPrincipalReason,
    cause?: unknown,
  ) {
    super("invalid_system_principal", { cause })
    this.name = "InvalidSystemPrincipalError"
    Object.freeze(this)
  }
}

export class InvalidSystemTotpCredentialError extends DomainError {
  readonly code = "invalid_system_totp_credential" as const

  constructor(
    readonly reason: InvalidSystemTotpCredentialReason,
    cause?: unknown,
  ) {
    super("invalid_system_totp_credential", { cause })
    this.name = "InvalidSystemTotpCredentialError"
    Object.freeze(this)
  }
}

export class InvalidSystemTotpLoginChallengeError extends DomainError {
  readonly code = "invalid_system_totp_login_challenge" as const

  constructor(
    readonly reason: InvalidSystemTotpLoginChallengeReason,
    cause?: unknown,
  ) {
    super("invalid_system_totp_login_challenge", { cause })
    this.name = "InvalidSystemTotpLoginChallengeError"
    Object.freeze(this)
  }
}
