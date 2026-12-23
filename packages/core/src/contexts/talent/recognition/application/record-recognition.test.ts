import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ConflictError } from "@open-base/core/lib/errors"
import { RecordRecognition } from "@open-base/core/talent/recognition/application/record-recognition"
import { RecognitionEntity } from "@open-base/core/talent/recognition/domain/entities/recognition.entity"
import { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"
import { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import { expect, test } from "vitest"

const sender = crypto.randomUUID()
const gift = {
  id: crypto.randomUUID(),
  expected_revision: 0 as const,
  recipient_id: crypto.randomUUID(),
  points: 10,
  message: "Thank you",
  status: "given" as const,
}
const session = { key: "key", sender, now: new Date("2027-01-01T00:00:00Z") }

function fake(isRecorded: boolean) {
  const saved: RecognitionEntity[] = []
  const useCase = new RecordRecognition(unitContext, {
    recognitionRepository: repositoryFake(RecognitionRepository, {
      load: async () => ({
        replay: isRecorded
          ? new RecognitionEntity({
              version: new RecognitionChangeValue(gift),
              senderId: sender,
              month: "2027-01",
            })
          : null,
        original: null,
      }),
      save: async (entity: RecognitionEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: 1 }
      },
    }),
  })
  return { saved, useCase }
}

test("在籍しない人への称賛と、取り消しから始まる称賛を別の符号で断る", async () => {
  const store = fake(false)
  const inactive = await store.useCase.execute({ ...gift, ...session, isRecipientActive: false })
  expect(inactive).toBeInstanceOf(ConflictError)
  expect(inactive).toMatchObject({ code: "recognition_recipient_inactive" })
  expect(
    await store.useCase.execute({
      ...gift,
      ...session,
      status: "cancelled",
      isRecipientActive: true,
    }),
  ).toMatchObject({ code: "invalid_recognition_transition" })
  expect(store.saved).toEqual([])
})

test("受け取る人が退職した後も、同じ冪等キーの再送は保存した版を返す", async () => {
  const resent = fake(true)
  expect(await resent.useCase.execute({ ...gift, ...session, isRecipientActive: false })).toEqual({
    id: gift.id,
    revision: 1,
  })
  expect(resent.saved).toEqual([])
})
