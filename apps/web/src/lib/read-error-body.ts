/** 空の応答は空文字、通信中に失った本文は null。呼び出し元による中断はそのまま伝える。 */
export async function readErrorBody(
  response: Response,
  signal?: AbortSignal | null,
): Promise<string | null> {
  signal?.throwIfAborted()
  try {
    return await response.text()
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof Error && error.name === "AbortError") {
      throw error
    }
    return null
  }
}
