/** HTTPSか、手元で動かす開発用IdPのloopbackだけを受け付ける。 */
export function isSecureOidcUrl(url: URL): boolean {
  if (url.protocol === "https:") {
    return true
  }
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")
}
