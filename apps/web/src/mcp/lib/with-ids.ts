/** Company の一覧は `id` を繰り返しの問い合わせで受ける。 */
export function withIds(path: string, ids: string | string[] | undefined): string {
  if (ids === undefined) {
    return path
  }
  const search = new URLSearchParams()
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    search.append("id", id)
  }
  return `${path}?${search.toString()}`
}
