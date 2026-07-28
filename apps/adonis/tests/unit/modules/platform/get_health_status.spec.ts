import { test } from '@japa/runner'
import { GetHealthStatus } from '#modules/platform/application/queries/get_health_status'
import { Clock } from '#modules/platform/application/ports/clock'

class FixedClock extends Clock {
  now() {
    return new Date('2026-07-28T18:00:00.000Z')
  }
}

test.group('GetHealthStatus', () => {
  test('returns the compatible service status at the injected time', ({ assert }) => {
    const result = new GetHealthStatus(new FixedClock()).execute()

    assert.deepEqual(result, {
      status: 'ok',
      timestamp: '2026-07-28T18:00:00.000Z',
      service: 'packmind-api',
    })
  })
})
