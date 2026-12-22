/** 業務へ渡す前に外すヘッダー。サインインの資格と、送り手を結び付けうる識別の値。 */
const IDENTIFYING_HEADERS = [
  "authorization",
  "cookie",
  "x-system-step-up",
  "x-request-id",
  "x-open-base-client",
  "cf-access-jwt-assertion",
] as const

/** 要求から、サインインの資格と送り手を結び付けうる識別のヘッダーを外す。 */
export function withoutCredentials(request: Request) {
  const headers = new Headers(request.headers)
  for (const name of IDENTIFYING_HEADERS) {
    headers.delete(name)
  }
  return new Request(request, { headers })
}
