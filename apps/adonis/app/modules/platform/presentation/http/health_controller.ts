// biome-ignore lint/style/useImportType: Adonis IoC needs the runtime class token for constructor injection.
import { GetHealthStatus } from '#modules/platform/application/queries/get_health_status'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

@inject()
export default class HealthController {
  constructor(private readonly getHealthStatus: GetHealthStatus) {}

  show({ response }: HttpContext) {
    return response.ok(this.getHealthStatus.execute())
  }
}
