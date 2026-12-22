/** /system/health */
import { publicFactory } from "@/api/http/factory"

// @authorization public - versioned health checkは認証前に到達できてよい
export const GET = publicFactory.createHandlers((context) => context.json({ status: "ok" }, 200))
