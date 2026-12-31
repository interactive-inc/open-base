/** 専用の領域を渡し終えたら、解放を待つ間のメモリを抑える。ES2024 より前は通常の回収に任せる。 */
export function releaseOwnedBytes(bytes: Uint8Array<ArrayBuffer>): void {
  if (
    bytes.byteLength > 0 &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength &&
    "transfer" in bytes.buffer &&
    typeof bytes.buffer.transfer === "function"
  ) {
    bytes.buffer.transfer(0)
  }
}
