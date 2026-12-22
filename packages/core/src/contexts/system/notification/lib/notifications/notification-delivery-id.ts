import { z } from "zod"

export type NotificationDeliveryId = z.infer<typeof notificationDeliveryIdSchema>

export const notificationDeliveryIdSchema = z.uuid().brand<"NotificationDeliveryId">()
