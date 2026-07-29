import { test } from '@japa/runner'

test.group('GET /api/v0/healthcheck', () => {
  test('reports the API process as healthy', async ({ client, assert }) => {
    const response = await client.get('/api/v0/healthcheck')

    response.assertStatus(200)
    response.assertBodyContains({ status: 'ok', service: 'packmind-api' })
    assert.match(response.body().timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u)
  })
})
