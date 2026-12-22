import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireAvailableFacility } from "@open-base/core/asset/equipment/interface/queries/require-available-facility"
import { RequireUnbookedFacility } from "@open-base/core/asset/booking/interface/queries/require-unbooked-facility"
import { RequireFacilityUnreferenced } from "@open-base/core/asset/booking/interface/queries/require-facility-unreferenced"

export class FacilityGuards {
  constructor(
    private readonly c: Context,
    private readonly now: Date,
  ) {}
  readonly available = (id: string) => {
    const equipment = new RequireAvailableFacility(this.c)
    return equipment.execute({ id })
  }
  readonly unbooked = (id: string) => {
    const bookings = new RequireUnbookedFacility(this.c)
    return bookings.execute({ id, now: this.now })
  }
  readonly unreferenced = (id: string) => {
    const bookings = new RequireFacilityUnreferenced(this.c)
    return [bookings.execute({ facilityId: id })]
  }
}
