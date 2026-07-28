import { Clock } from '#modules/platform/application/ports/clock'

export class SystemClock extends Clock {
  now(): Date {
    return new Date()
  }
}
