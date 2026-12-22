import { type MeetingBody } from "@open-base/core/governance/resolution/lib/meeting-body-rules"

/** 備え置く書類と場所。本店の議事録、支店の議事録の写し、本店の決議の省略の書面。 */
export type RetentionEntry = Readonly<{
  document: "minutes" | "minutes_copy" | "written_consents"
  place: "head_office" | "branch"
  years: number
  keep_until: string
}>

const DAY = 86_400_000

const parse = (value: string) => {
  const parts = value.split("-").map(Number) as [number, number, number]
  const year = parts[0]
  const month = parts[1]
  const day = parts[2]
  return { year, month, day }
}

const format = (time: number) => new Date(time).toISOString().slice(0, 10)

/**
 * 「ある日から何年間」備え置く期間の最後の日。民法140条により初日を算入せず翌日から起算し、143条2項により最後の年の
 * 起算日に応当する日の前日に満了する。応当する日が無ければ、その月の末日に満了する。
 */
function keepUntil(from: string, years: number) {
  const start = format(Date.parse(`${from}T00:00:00Z`) + DAY)
  const parsed = parse(start)
  const year = parsed.year
  const month = parsed.month
  const day = parsed.day
  const last = new Date(Date.UTC(year + years, month, 0)).getUTCDate()
  if (day > last) {
    return format(Date.UTC(year + years, month - 1, last))
  }
  return format(Date.UTC(year + years, month - 1, day) - DAY)
}

/**
 * 会議の議事録を備え置く期間。株主総会は会日から10年本店に、写しを5年支店に（会社法318条2項、3項）、取締役会は10年本店に
 * （371条1項）、監査役会は10年本店に（394条1項）。支店の写しが要らない場合（318条3項ただし書）かは判定せず、期間だけを
 * 示す。
 */
function meetingRetention(body: MeetingBody, heldOn: string): RetentionEntry[] {
  const minutes: RetentionEntry = {
    document: "minutes",
    place: "head_office",
    years: 10,
    keep_until: keepUntil(heldOn, 10),
  }
  if (body !== "shareholders") {
    return [minutes]
  }
  return [
    minutes,
    {
      document: "minutes_copy",
      place: "branch",
      years: 5,
      keep_until: keepUntil(heldOn, 5),
    },
  ]
}

/** 決議の省略の同意の書面を備え置く期間。決議があったとみなされた日から10年本店に（会社法319条2項、371条1項）。 */
function writtenRetention(resolvedOn: string): RetentionEntry[] {
  return [
    {
      document: "written_consents",
      place: "head_office",
      years: 10,
      keep_until: keepUntil(resolvedOn, 10),
    },
  ]
}
export const keepUntilRules = Object.freeze({ keepUntil, meetingRetention, writtenRetention })
