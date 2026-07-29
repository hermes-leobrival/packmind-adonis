import type { Clock } from '#modules/platform/application/ports/clock'

export type HealthStatus = {
  status: 'ok'
  timestamp: string
  service: 'packmind-api'
}

export class GetHealthStatus {
  constructor(private readonly clock: Clock) {}

  execute(): HealthStatus {
    return {
      status: 'ok',
      timestamp: this.clock.now().toISOString(),
      service: 'packmind-api',
    }
  }
}
