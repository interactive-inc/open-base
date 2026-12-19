/** APIはオリジンの `/api` 配下にある。接続先の設定とtokenの保存はオリジン単位のまま扱う。 */
export function apiUrl(path: string, baseUrl: string): URL {
  return new URL(`/api${path}`, baseUrl)
}
