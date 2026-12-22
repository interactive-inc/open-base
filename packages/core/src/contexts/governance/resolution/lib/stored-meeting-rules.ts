import { z } from "zod"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import { frozenReferencesRules } from "@open-base/core/governance/resolution/lib/frozen-references-rules"

export type StoredMeetingCommand = z.infer<typeof schema>

/** 保存した会議の版。受け取った内容に、固定した版を足したもの。 */
const schema = z
  .strictObject({
    ...MeetingChangeValue.meetingFields,
    frozen: frozenReferencesRules.schema,
  })
  .superRefine(MeetingChangeValue.checkMeeting)
export const storedMeetingRules = Object.freeze({ schema })
