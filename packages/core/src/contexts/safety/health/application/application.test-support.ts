/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement
