import { expect, test } from "vitest"
import { AttachmentScanSettingValue } from "@open-base/core/attachment/attachment/domain/values/attachment-scan-setting.value"

test("検査を構成しない明示は true だけで、未知の値は誤り", () => {
  expect(AttachmentScanSettingValue.create(undefined)).toMatchObject({ notConfigured: false })
  expect(AttachmentScanSettingValue.create("")).toMatchObject({ notConfigured: false })
  expect(AttachmentScanSettingValue.create("false")).toMatchObject({ notConfigured: false })
  expect(AttachmentScanSettingValue.create("true")).toMatchObject({ notConfigured: true })
  expect(AttachmentScanSettingValue.create("yes")).toBeInstanceOf(Error)
})
