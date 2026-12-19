import { sqliteTable, text } from "drizzle-orm/sqlite-core"

export const companyCalendarDays = sqliteTable("company_calendar_days", {
  id: text("id").primaryKey().notNull(),
  calendarDate: text("calendar_date").notNull(),
  kind: text("kind").notNull(),
  name: text("name"),
  createdAt: text("created_at").notNull(),
  legacyId: text("legacy_id").unique(),
})
