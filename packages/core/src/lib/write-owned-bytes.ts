import { releaseOwnedBytes } from "@open-base/core/lib/release-owned-bytes"

type Bytes = Uint8Array<ArrayBuffer>

/**
 * 受け取り側が書き込みを終えるまで待ち、送信済みの専用バッファを解放する。
 * 入力はバッファを再利用せず、出力は書き込み後に参照を残さないこと。
 * 同じ領域の別の範囲を続けて使う場合があるので、部分ビューでは切り離さない。
 */
export async function writeOwnedBytes(
  content: ReadableStream<Bytes>,
  destination: WritableStream<Bytes>,
): Promise<void> {
  const writer = destination.getWriter()
  try {
    for await (const chunk of content) {
      await writer.write(chunk)
      releaseOwnedBytes(chunk)
    }
    await writer.close()
  } catch (cause) {
    // 切断した出力の後始末を待たず、失敗の理由を呼び出し側に戻す。
    writer.abort(cause).catch(() => undefined)
    throw cause
  } finally {
    writer.releaseLock()
  }
}
