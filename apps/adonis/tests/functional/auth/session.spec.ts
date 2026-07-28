import { test } from '@japa/runner'

test.group('POST /login', () => {
  test('rejects malformed credentials before authentication', async ({ client }) => {
    const response = await client
      .post('/login')
      .withCsrfToken()
      .header('Accept', 'application/json')
      .json({ email: 'not-an-email', password: 'short' })

    response.assertStatus(422)
  })
})
