import { AsyncLocalStorage } from "node:async_hooks"

type Invocation = { id: string; tool: string }

/** 実行中のツールの呼び出し。ツールの中から送るAPI要求を、呼び出しの識別子と結び付ける。 */
export const toolInvocation = new AsyncLocalStorage<Invocation>()
