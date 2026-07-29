import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { format, resolveConfig } from 'prettier'
import ts from 'typescript'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '../../..')
const legacyRoot = join(repositoryRoot, 'apps/api/src/app')
const assignmentsPath = join(scriptDirectory, 'legacy_route_assignments.txt')
const fixturesDirectory = join(repositoryRoot, 'apps/adonis/tests/fixtures/contracts/api-v0')
const manifestPath = join(fixturesDirectory, 'manifest.json')
const pinnedCommit = 'a57245578772861ba39c371415e7c74dd2148ecb'

const httpDecorators = new Map([
  ['Get', 'GET'],
  ['Post', 'POST'],
  ['Put', 'PUT'],
  ['Patch', 'PATCH'],
  ['Delete', 'DELETE'],
])

const statusConstants = new Map([
  ['OK', 200],
  ['CREATED', 201],
  ['ACCEPTED', 202],
  ['NO_CONTENT', 204],
  ['MOVED_PERMANENTLY', 301],
  ['FOUND', 302],
  ['BAD_REQUEST', 400],
  ['UNAUTHORIZED', 401],
  ['FORBIDDEN', 403],
  ['NOT_FOUND', 404],
  ['CONFLICT', 409],
  ['INTERNAL_SERVER_ERROR', 500],
])

// Mounts are the static projection of RouterModule.register() in app.module.ts.
// Keeping them explicit makes drift reviewable without booting NestJS or its infrastructure.
const controllerMounts = new Map([
  ['accounts/organizations/organizations.controller.ts', 'organizations'],
  ['app.controller.ts', ''],
  ['auth/auth.controller.ts', 'auth'],
  ['sse/sse.controller.ts', 'sse'],
  ['organizations/organizations.controller.ts', 'organizations/:orgId'],
  ['organizations/users/users.controller.ts', 'organizations/:orgId/users'],
  ['organizations/deployments/deployments.controller.ts', 'organizations/:orgId/deployments'],
  [
    'organizations/deployments/targets/targets.controller.ts',
    'organizations/:orgId/deployments/targets',
  ],
  ['organizations/plugins/plugins.controller.ts', 'organizations/:orgId/plugins'],
  ['organizations/git/providers/git-providers.controller.ts', 'organizations/:orgId/git/providers'],
  [
    'organizations/git/repositories/git-repositories.controller.ts',
    'organizations/:orgId/git/repositories',
  ],
  ['organizations/llm/llm.controller.ts', 'organizations/:orgId/llm'],
  ['organizations/skills/skills.controller.ts', 'organizations/:orgId/skills'],
  ['organizations/playbook/playbook.controller.ts', 'organizations/:orgId/playbook'],
  ['organizations/spaces/spaces.controller.ts', 'organizations/:orgId/spaces'],
  [
    'organizations/spaces/members/members.controller.ts',
    'organizations/:orgId/spaces/:spaceId/members',
  ],
  [
    'organizations/spaces/commands/commands.controller.ts',
    'organizations/:orgId/spaces/:spaceId/recipes',
  ],
  [
    'organizations/spaces/packages/packages.controller.ts',
    'organizations/:orgId/spaces/:spaceId/packages',
  ],
  [
    'organizations/spaces/skills/skills.controller.ts',
    'organizations/:orgId/spaces/:spaceId/skills',
  ],
  [
    'organizations/spaces/standards/standards.controller.ts',
    'organizations/:orgId/spaces/:spaceId/standards',
  ],
  [
    'organizations/spaces/standards/rules/rules.controller.ts',
    'organizations/:orgId/spaces/:spaceId/standards/:standardId/rules',
  ],
])

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

function decoratorsOf(node) {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : []
}

function decoratorCall(node) {
  const expression = node.expression
  if (ts.isIdentifier(expression)) return { name: expression.text, arguments: [] }
  if (!ts.isCallExpression(expression) || !ts.isIdentifier(expression.expression)) return null
  return { name: expression.expression.text, arguments: [...expression.arguments] }
}

function stringValues(node) {
  if (!node) return ['']
  if (ts.isStringLiteralLike(node)) return [node.text]
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap((element) =>
      ts.isStringLiteralLike(element) ? [element.text] : []
    )
  }
  return []
}

function joinRoute(...segments) {
  const route = segments
    .filter(Boolean)
    .join('/')
    .replaceAll(/\/{2,}/g, '/')
    .replace(/^\//, '')
  return route.length === 0 ? '/' : `/${route}`
}

function statusFromExpression(expression) {
  if (ts.isNumericLiteral(expression)) return Number(expression.text)
  if (ts.isPropertyAccessExpression(expression)) return statusConstants.get(expression.name.text)
  return undefined
}

function requestContract(methodNode, sourceFile) {
  const query = []
  let body = { state: 'absent', type: null }
  for (const parameter of methodNode.parameters) {
    for (const decorator of decoratorsOf(parameter)) {
      const call = decoratorCall(decorator)
      if (!call) continue
      if (call.name === 'Query') {
        query.push({
          name:
            call.arguments[0] && ts.isStringLiteralLike(call.arguments[0])
              ? call.arguments[0].text
              : null,
          type: parameter.type?.getText(sourceFile) ?? 'unknown',
        })
      }
      if (call.name === 'Body') {
        body = {
          state: 'present',
          type: parameter.type?.getText(sourceFile) ?? 'unknown',
        }
      }
    }
  }
  return { query, body }
}

function responseContract(methodNode, sourceFile, method) {
  const source = methodNode.getText(sourceFile)
  const explicitStatuses = decoratorsOf(methodNode)
    .map(decoratorCall)
    .filter((call) => call?.name === 'HttpCode')
    .flatMap((call) => {
      const value = call?.arguments[0] && statusFromExpression(call.arguments[0])
      return value === undefined ? [] : [value]
    })
  const dynamicStatuses = [...source.matchAll(/\.status\(HttpStatus\.([A-Z_]+)\)/g)]
    .map((match) => statusConstants.get(match[1]))
    .filter((value) => value !== undefined)
  const numericStatuses = [...source.matchAll(/\.status\((\d{3})\)/g)].map((match) =>
    Number(match[1])
  )
  const statuses = [...new Set([...explicitStatuses, ...dynamicStatuses, ...numericStatuses])]
  const hasManualResponse = methodNode.parameters.some((parameter) =>
    decoratorsOf(parameter).some((decorator) => decoratorCall(decorator)?.name === 'Res')
  )
  if (statuses.length === 0 && !hasManualResponse) statuses.push(method === 'POST' ? 201 : 200)

  const explicitContentTypes = [
    ...source.matchAll(/setHeader\(\s*['"]Content-Type['"]\s*,\s*['"]([^'"]+)/g),
  ].map((match) => match[1])
  const contentTypes = [...new Set(explicitContentTypes)]
  if (contentTypes.length === 0 && !hasManualResponse) contentTypes.push('application/json')

  return {
    statuses: {
      state: statuses.length > 0 ? 'known' : 'unknown',
      values: statuses,
    },
    contentTypes: {
      state: contentTypes.length > 0 ? 'known' : 'unknown',
      values: contentTypes,
    },
  }
}

function authContract(classNode, methodNode) {
  const methodDecorators = decoratorsOf(methodNode).map(decoratorCall)
  if (methodDecorators.some((call) => call?.name === 'Public')) {
    return { mode: 'public', mechanisms: [], organizationGuard: false }
  }
  const organizationGuard = decoratorsOf(classNode)
    .map(decoratorCall)
    .some(
      (call) =>
        call?.name === 'UseGuards' &&
        call.arguments.some(
          (argument) => ts.isIdentifier(argument) && argument.text === 'OrganizationAccessGuard'
        )
    )
  return {
    mode: 'global-auth-guard',
    mechanisms: ['jwt-cookie', 'api-key'],
    organizationGuard,
  }
}

function parseHandlers() {
  const handlers = []
  if (process.env.DEBUG_MANIFEST) console.error(`Walking ${legacyRoot}`)
  const controllerFiles = walk(legacyRoot).filter((path) => path.endsWith('.controller.ts'))
  if (process.env.DEBUG_MANIFEST) console.error(`Found ${controllerFiles.length} controllers`)
  for (const absolutePath of controllerFiles) {
    const controllerPath = relative(legacyRoot, absolutePath).replaceAll('\\\\', '/')
    if (process.env.DEBUG_MANIFEST) console.error(`Parsing ${controllerPath}`)
    const mount = controllerMounts.get(controllerPath)
    const sourceText = readFileSync(absolutePath, 'utf8')
    const sourceFile = ts.createSourceFile(
      absolutePath,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    )
    for (const classNode of sourceFile.statements.filter(ts.isClassDeclaration)) {
      const controllerName = classNode.name?.text
      if (!controllerName) continue
      for (const member of classNode.members.filter(ts.isMethodDeclaration)) {
        const methodName = member.name?.getText(sourceFile)
        if (!methodName) continue
        const routeDecorator = decoratorsOf(member)
          .map(decoratorCall)
          .find((call) => call && httpDecorators.has(call.name))
        if (!routeDecorator) continue
        if (mount === undefined) throw new Error(`Missing RouterModule mount for ${controllerPath}`)
        const method = httpDecorators.get(routeDecorator.name)
        const routePaths = stringValues(routeDecorator.arguments[0])
        if (routePaths.length === 0)
          throw new Error(`Unsupported route expression in ${controllerPath}`)
        const id = `${controllerName}.${methodName}`
        handlers.push({
          id,
          legacyController: `${controllerPath}#${controllerName}.${methodName}`,
          method,
          paths: routePaths.map((routePath) => joinRoute(mount, routePath)),
          auth: authContract(classNode, member),
          request: requestContract(member, sourceFile),
          response: responseContract(member, sourceFile, method),
        })
      }
    }
  }
  return handlers.sort((left, right) => left.id.localeCompare(right.id))
}

function parseAssignments() {
  let issue = null
  return readFileSync(assignmentsPath, 'utf8')
    .split('\n')
    .flatMap((line) => {
      const value = line.trim()
      if (value.length === 0 || value.startsWith('# ')) return []
      if (/^#\d+$/.test(value)) {
        issue = Number(value.slice(1))
        return []
      }
      if (!issue) throw new Error(`Route without issue assignment: ${value}`)
      const separator = value.indexOf(' ')
      return [{ method: value.slice(0, separator), path: value.slice(separator + 1), issue }]
    })
}

function buildManifest() {
  const handlers = parseHandlers()
  const concrete = new Map()
  for (const handler of handlers) {
    for (const path of handler.paths) {
      const key = `${handler.method} ${path}`
      if (concrete.has(key)) throw new Error(`Legacy route collision: ${key}`)
      concrete.set(key, { handler, aliasOfKey: null })
    }
  }
  for (const [key, value] of [...concrete]) {
    if (!key.includes('/spaces/:spaceId/recipes')) continue
    const aliasKey = key.replace('/spaces/:spaceId/recipes', '/spaces/:spaceId/commands')
    if (concrete.has(aliasKey)) throw new Error(`Alias route collision: ${aliasKey}`)
    concrete.set(aliasKey, { handler: value.handler, aliasOfKey: key })
  }

  const assignments = parseAssignments()
  const assignmentKeys = assignments.map(({ method, path }) => `${method} ${path}`)
  const duplicateAssignments = assignmentKeys.filter(
    (key, index) => assignmentKeys.indexOf(key) !== index
  )
  if (duplicateAssignments.length > 0) {
    throw new Error(
      `Routes assigned more than once: ${[...new Set(duplicateAssignments)].join(', ')}`
    )
  }
  const unknownAssignments = assignmentKeys.filter((key) => !concrete.has(key))
  const unassignedRoutes = [...concrete.keys()].filter((key) => !assignmentKeys.includes(key))
  if (unknownAssignments.length > 0 || unassignedRoutes.length > 0) {
    throw new Error(
      `Assignment drift. Unknown: ${unknownAssignments.join(', ') || 'none'}; unassigned: ${unassignedRoutes.join(', ') || 'none'}`
    )
  }

  const routeIds = new Map(
    assignmentKeys.map((key, index) => [key, `route-${String(index + 1).padStart(3, '0')}`])
  )
  const routes = assignments.map(({ method, path, issue }) => {
    const key = `${method} ${path}`
    const { handler, aliasOfKey } = concrete.get(key)
    return {
      id: routeIds.get(key),
      handlerId: handler.id,
      method,
      path,
      auth: handler.auth,
      response: handler.response,
      request: handler.request,
      legacyController: handler.legacyController,
      issue,
      aliasOf: aliasOfKey ? routeIds.get(aliasOfKey) : null,
      evidence: {
        category: 'oss',
        source: handler.legacyController,
      },
    }
  })

  return {
    schemaVersion: 1,
    generatedBy: 'apps/adonis/scripts/generate_legacy_route_manifest.mjs',
    source: {
      repository: 'https://github.com/PackmindHub/packmind',
      commit: pinnedCommit,
      edition: 'oss',
      routingSource: 'apps/api/src/app/app.module.ts',
    },
    unknownPolicy:
      'Values not statically deducible from OSS source are explicitly marked unknown; absent inputs are marked absent.',
    handlers: handlers.map(({ id, legacyController, method, paths }) => ({
      id,
      legacyController,
      method,
      declaredPaths: paths,
    })),
    routes,
    evidenceMatrix: {
      categories: [
        { id: 'oss', availability: 'present', routeCount: routes.length },
        { id: 'client-only', availability: 'absent', routeCount: 0 },
        { id: 'proprietary-unavailable', availability: 'absent', routeCount: 0 },
      ],
    },
  }
}

const manifest = buildManifest()
const prettierOptions = { ...(await resolveConfig(manifestPath)), filepath: manifestPath }
const serialized = await format(JSON.stringify(manifest), prettierOptions)
const consumerFixtures = await Promise.all(
  ['frontend', 'cli'].map(async (consumer) => ({
    path: join(fixturesDirectory, `${consumer}.json`),
    serialized: await format(
      JSON.stringify({
        consumer,
        manifest: './manifest.json',
        routeSelection: { evidenceCategory: 'oss' },
      }),
      prettierOptions
    ),
  }))
)
if (process.argv.includes('--check')) {
  const staleFiles = [
    ...(readFileSync(manifestPath, 'utf8') === serialized ? [] : [manifestPath]),
    ...consumerFixtures
      .filter(({ path, serialized: fixture }) => readFileSync(path, 'utf8') !== fixture)
      .map(({ path }) => path),
  ]
  if (staleFiles.length > 0) {
    console.error(`Legacy route fixtures are stale: ${staleFiles.join(', ')}`)
    process.exitCode = 1
  }
} else {
  writeFileSync(manifestPath, serialized)
  for (const fixture of consumerFixtures) writeFileSync(fixture.path, fixture.serialized)
  console.log(
    `Generated ${manifest.handlers.length} handlers and ${manifest.routes.length} routes.`
  )
}
