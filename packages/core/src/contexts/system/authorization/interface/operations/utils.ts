const rejection = {
  machine:
    /(?:bad JSON path:|JSON path error near)\s*['"]system_machine_authorization_changed['"]/i,
  human: /(?:bad JSON path:|JSON path error near)\s*['"]system_human_authorization_changed['"]/i,
}

/** 保存時の認可再照合で、指定した主体の拒否が発生したかを原因の連鎖から調べる。 */
export function isAuthorizationRejected(kind: keyof typeof rejection, cause: unknown) {
  const visited = new Set<Error>()
  for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
    if (rejection[kind].test(error.message)) {
      return true
    }
    visited.add(error)
  }
  return false
}
