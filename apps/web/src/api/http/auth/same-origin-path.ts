/** 戻り先は同じoriginの経路だけにし、外部サイトへのリダイレクトに使わせない。 */
export function sameOriginPath(value: string | undefined): string {
  if (value === undefined || !value.startsWith("/") || value.startsWith("//")) {
    return "/"
  }
  for (const character of value) {
    if (character === "\\" || character.charCodeAt(0) < 32) {
      return "/"
    }
  }
  return value
}
