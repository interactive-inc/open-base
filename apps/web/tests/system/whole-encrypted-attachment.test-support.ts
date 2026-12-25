/**
 * 本体を丸ごと一度に暗号化していた頃の作りが、試験用の鍵（`createSystemAttachmentTestKekEnvironment(1)`）で作った添付。
 * その作りはもう無いので、作った値をそのまま置き、前に預けた物を読めることを確かめるために使う。
 */
export const wholeEncryptedAttachment = {
  plaintext: new TextEncoder().encode("本体を丸ごと暗号化して預けた添付"),
  plaintextSha256: "94748ace67fb4344e7b87510081f4b26f570b066f6bff19b1328c11fe0812ede",
  ciphertext: Uint8Array.from(
    atob(
      "H7lc5ctYccunhjaQAPrw0B2xBAuppJI7rcxULQTv7LWbro1VoiuMMou13NuN8WH1hhIUymZEzpF0ptSMHIDA1Q==",
    ),
    (character) => character.charCodeAt(0),
  ),
  contentIv: "at41ijALmNVxi9JF",
  wrappedDek: "Ya9pLwHCmSz6bf7735xY0DMEwm3aFJoQBI1MHBOGY4qQOUn8+Phu92i+/AeCsUJP",
  wrappedDekIv: "segc14w0qCzadDwZ",
  kekVersion: 1,
} as const
