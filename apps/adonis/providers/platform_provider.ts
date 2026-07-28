import { Clock } from '#modules/platform/application/ports/clock'
import { GetHealthStatus } from '#modules/platform/application/queries/get_health_status'
import { SystemClock } from '#modules/platform/infrastructure/time/system_clock'
import type { ApplicationService } from '@adonisjs/core/types'

export default class PlatformProvider {
  constructor(protected app: ApplicationService) {}

  register() {
    this.app.container.singleton(Clock, () => new SystemClock())
    this.app.container.singleton(GetHealthStatus, async (resolver) => {
      return new GetHealthStatus(await resolver.make(Clock))
    })
  }
}
