/** URLのpath segmentへ値を入れる。入力のschemaで形を絞ったうえで、ここでも符号化する。 */
export function segment(value: string | number): string {
  return encodeURIComponent(String(value))
}
