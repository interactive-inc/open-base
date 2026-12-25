import { createHash } from "node:crypto"

/** 大きさの決まった流れ。届いた量が決めた大きさと違えば失敗する。渡した側がすぐに手放せるように、写して流す。 */
class FixedLengthStream extends TransformStream<Uint8Array, Uint8Array> {
  constructor(expected: number) {
    let received = 0

    super({
      transform(chunk, controller) {
        received += chunk.byteLength

        if (received > expected) {
          throw new TypeError("Attempt to write too many bytes through a FixedLengthStream.")
        }

        controller.enqueue(chunk.slice())
      },
      flush() {
        if (received !== expected) {
          throw new TypeError("FixedLengthStream did not see all expected bytes before close().")
        }
      },
    })
  }
}

/** 流れてきたバイト列のハッシュを求める書き込み先。 */
class DigestStream extends WritableStream<Uint8Array> {
  readonly digest: Promise<ArrayBuffer>

  constructor(algorithm: string) {
    const hash = createHash(algorithm.replace("-", "").toLowerCase())
    const digest = Promise.withResolvers<ArrayBuffer>()

    super({
      write(chunk) {
        hash.update(chunk)
      },
      close() {
        digest.resolve(new Uint8Array(hash.digest()).buffer)
      },
      abort(cause) {
        digest.reject(cause)
      },
    })

    this.digest = digest.promise
  }
}

/** 渡した列が決めた数まで埋まるか、流れが終わるまで待つ。終わった時に途中まで埋まっていれば、その分を返す。 */
async function readAtLeast(
  this: ReadableStreamBYOBReader,
  minimum: number,
  view: Uint8Array<ArrayBuffer>,
) {
  let buffer = view.buffer
  let filled = 0

  for (;;) {
    const next = await this.read(new Uint8Array(buffer, filled))

    if (next.value === undefined) {
      return next
    }

    buffer = next.value.buffer
    filled += next.value.byteLength

    if (next.done || filled >= minimum) {
      return { done: filled === 0, value: new Uint8Array(buffer, 0, filled) }
    }
  }
}

// Workers だけが持つ流れの部品を、Node で動く試験に足す。本物の動きは、workerd で動かす添付の試験が確かめる。
Object.assign(globalThis, { FixedLengthStream })
Object.assign(crypto, { DigestStream })
Object.assign(ReadableStreamBYOBReader.prototype, { readAtLeast })
