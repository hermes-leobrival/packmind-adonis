import { test } from '@japa/runner'

const inactiveAuthRoutes = [
  { method: 'get', path: '/login' },
  { method: 'post', path: '/login' },
  { method: 'get', path: '/signup' },
  { method: 'post', path: '/signup' },
  { method: 'post', path: '/logout' },
] as const

test.group('Generated authentication shell', () => {
  for (const route of inactiveAuthRoutes) {
    test(`${route.method.toUpperCase()} ${route.path} stays disabled before Identity migration`, async ({
      client,
    }) => {
      const response = await client[route.method](route.path).header('Accept', 'application/json')

      response.assertStatus(404)
    })
  }

  test('documents the security boundary', ({ assert }) => {
    assert.equal(
      inactiveAuthRoutes.length,
      5,
      'Adding an auth route requires Identity parity, rate limiting, and tenant security evidence'
    )
  })
})
