/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

/** 決まった乱数。確認の番号を試験で決めるために使う。 */
export const fixedRandom = (seed: number) => (length: number) =>
  new Uint8Array(length).map((_, index) => (index * 31 + seed) % 256)
