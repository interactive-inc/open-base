/**
 * 小文字のUUIDだけを保存する SQLite の CHECK 述語。版は v1〜v8、variant は 0b10 に限る。
 *
 * 入口は `z.uuid().lowercase()` で検査する。SQLite に正規表現が無いため GLOB を使うが、`[0-9a-f]` を36個並べた
 * GLOB は D1 が "LIKE or GLOB pattern too complex" で拒否する。node:sqlite は通すので、D1 での成立は
 * `uuid-check-predicate.d1.test.ts` で確かめる。
 *
 * @param column 検査対象の列名。SQL 識別子としてそのまま埋め込むので、固定の列名だけを渡す
 */
export function uuidCheckPredicate(column: string): string {
  if (/^[a-z_][a-z0-9_]*$/.test(column) === false) {
    throw new Error(`UUID の CHECK 述語に使えない列名です: ${column}`)
  }

  return [
    `length(${column}) = 36`,
    // 16進と区切り以外の文字を含まない。
    `${column} NOT GLOB '*[^0-9a-f-]*'`,
    // 区切りは定位置の4か所だけ。区切りを除いて32文字なら、区切りはちょうど4個になる。
    `substr(${column}, 9, 1) = '-'`,
    `substr(${column}, 14, 1) = '-'`,
    `substr(${column}, 19, 1) = '-'`,
    `substr(${column}, 24, 1) = '-'`,
    `length(replace(${column}, '-', '')) = 32`,
    // version は v1〜v8、variant は 0b10。nil UUID (v0) と max UUID (vf) はここで外れる。
    `substr(${column}, 15, 1) GLOB '[1-8]'`,
    `substr(${column}, 20, 1) GLOB '[89ab]'`,
  ].join(" AND ")
}
