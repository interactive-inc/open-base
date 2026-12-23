import type { z } from "zod"

/** 実在を確かめた暦日（`YYYY-MM-DD`）の文字列。`CalendarDateValue` だけが作り、確かめる前の文字列と区別する。 */
export type CalendarDate = string & z.$brand<"CalendarDate">
