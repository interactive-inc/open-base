type Range = Readonly<{ offset: number; length: number }>

/** System 添付テスト用のインメモリ object storage。 */
export class SystemAttachmentTestBucket {
  private readonly objects = new Map<string, Uint8Array<ArrayBuffer>>()

  /** 途中で切れた流れは、本物と同じく何も残さずに失敗する。 */
  async put(
    key: string,
    value: Uint8Array<ArrayBuffer> | ReadableStream,
    options?: { onlyIf?: { etagDoesNotMatch?: string } },
  ): Promise<{ key: string } | null> {
    const stored = new Uint8Array(await new Response(value).arrayBuffer())

    if (options?.onlyIf?.etagDoesNotMatch === "*" && this.objects.has(key)) {
      return null
    }

    this.objects.set(key, stored)

    return { key }
  }

  /** `size` は、範囲によらず本体の全部の大きさにする。 */
  async get(
    key: string,
    options?: { range?: Range },
  ): Promise<{ size: number; body: ReadableStream<Uint8Array> } | null> {
    const stored = this.objects.get(key)

    if (stored === undefined) {
      return null
    }

    const offset = options?.range?.offset ?? 0
    const length = options?.range?.length ?? stored.byteLength

    if (offset >= stored.byteLength) {
      throw new RangeError("The requested range is not satisfiable")
    }

    return {
      size: stored.byteLength,
      body: new Blob([stored.slice(offset, offset + length)]).stream(),
    }
  }

  async head(key: string): Promise<{ key: string } | null> {
    return this.objects.has(key) ? { key } : null
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key)
  }

  storedBytes(key: string): Uint8Array<ArrayBuffer> | null {
    return this.objects.get(key) ?? null
  }

  keys(): ReadonlyArray<string> {
    return [...this.objects.keys()]
  }

  size(): number {
    return this.objects.size
  }
}
