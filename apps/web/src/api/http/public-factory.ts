import { createFactory } from "hono/factory"

/** 利用者を確かめず、環境も読まない入口に使う。 */
export const publicFactory = createFactory()
