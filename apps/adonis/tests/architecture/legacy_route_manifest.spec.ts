import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'

type RouteContract = {
  id: string
  handlerId: string
  method: string
  path: string
  auth: { mode: string }
  response: {
    statuses: { state: 'known' | 'unknown'; values: number[] }
    contentTypes: { state: 'known' | 'unknown'; values: string[] }
  }
  request: { query: unknown[]; body: { state: 'present' | 'absent'; type: string | null } }
  legacyController: string
  issue: number
  aliasOf: string | null
  evidence: { category: string }
}

type Manifest = {
  schemaVersion: number
  source: { commit: string }
  handlers: Array<{ id: string }>
  routes: RouteContract[]
  evidenceMatrix: { categories: Array<{ id: string }> }
}

const fixturesDirectory = fileURLToPath(new URL('../fixtures/contracts/api-v0/', import.meta.url))
const manifestPath = `${fixturesDirectory}manifest.json`

test.group('Legacy route manifest', () => {
  test('freezes every legacy handler and concrete route', ({ assert }) => {
    assert.isTrue(existsSync(manifestPath), 'the generated route manifest must exist')

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest
    const routeKeys = manifest.routes.map((route) => `${route.method} ${route.path}`)
    const assignedIssues = manifest.routes.filter((route) => Number.isInteger(route.issue))
    const completeRoutes = manifest.routes.filter(
      (route) =>
        route.auth.mode.length > 0 &&
        ['known', 'unknown'].includes(route.response.statuses.state) &&
        Array.isArray(route.response.statuses.values) &&
        ['known', 'unknown'].includes(route.response.contentTypes.state) &&
        Array.isArray(route.response.contentTypes.values) &&
        Array.isArray(route.request.query) &&
        'body' in route.request &&
        route.legacyController.length > 0
    )

    assert.deepEqual(
      {
        schemaVersion: manifest.schemaVersion,
        pinnedCommit: manifest.source.commit,
        handlers: manifest.handlers.length,
        routes: manifest.routes.length,
        uniqueRoutes: new Set(routeKeys).size,
        uniqueHandlerIds: new Set(manifest.handlers.map(({ id }) => id)).size,
        assignedRoutes: assignedIssues.length,
        completeRoutes: completeRoutes.length,
        evidenceCategories: manifest.evidenceMatrix.categories.map(({ id }) => id).sort(),
      },
      {
        schemaVersion: 1,
        pinnedCommit: 'a57245578772861ba39c371415e7c74dd2148ecb',
        handlers: 144,
        routes: 155,
        uniqueRoutes: 155,
        uniqueHandlerIds: 144,
        assignedRoutes: 155,
        completeRoutes: 155,
        evidenceCategories: ['client-only', 'oss', 'proprietary-unavailable'],
      }
    )
  })

  test('expands the Recipes and Commands aliases from the same handlers', ({ assert }) => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest
    const commandAliases = manifest.routes.filter((route) => route.aliasOf !== null)

    assert.deepEqual(
      commandAliases.map((route) => ({
        method: route.method,
        path: route.path,
        aliasOf: route.aliasOf,
      })),
      manifest.routes
        .filter((route) => route.path.includes('/spaces/:spaceId/recipes'))
        .map((route) => ({
          method: route.method,
          path: route.path.replace('/recipes', '/commands'),
          aliasOf: route.id,
        }))
    )
  })

  for (const consumer of ['frontend', 'cli']) {
    test(`publishes a resolvable ${consumer} contract fixture`, ({ assert }) => {
      const fixturePath = `${fixturesDirectory}${consumer}.json`
      assert.isTrue(existsSync(fixturePath), `${consumer} fixture must exist`)

      const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
        consumer: string
        manifest: string
        routeSelection: { evidenceCategory: string }
      }

      assert.deepEqual(fixture, {
        consumer,
        manifest: './manifest.json',
        routeSelection: { evidenceCategory: 'oss' },
      })
    })
  }
})
