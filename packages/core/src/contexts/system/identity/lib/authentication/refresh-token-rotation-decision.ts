export type RefreshTokenRotationDecision = (typeof refreshTokenRotationDecisions)[number]

export const refreshTokenRotationDecisions = Object.freeze([
  "rotated",
  "reused",
  "invalid",
] as const)
