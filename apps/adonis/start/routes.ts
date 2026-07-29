/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'

const HealthController = () => import('#modules/platform/presentation/http/health_controller')

router.on('/').render('pages/home').as('home')
router.get('/api/v0/healthcheck', [HealthController, 'show']).as('api.v0.healthcheck')
