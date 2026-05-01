import { firingMessage, resolvedMessage } from './messages'
import type { AlertConfig, AlertMessage, AlertState } from './types'
import type { AlertCheck } from './rules'

export interface StateUpdate {
  key: string
  value: AlertState
  message?: AlertMessage
  markSentAt?: number
}

export function evaluateChecks(
  checks: AlertCheck[],
  oldStates: Map<string, AlertState>,
  config: AlertConfig,
  now: number,
): StateUpdate[] {
  const updates: StateUpdate[] = []

  for (const check of checks) {
    const old = oldStates.get(check.key) ?? null
    const wasFiring = old?.status === 'firing'

    if (check.firing) {
      const firstSeenAt = old?.status === 'pending' || wasFiring ? old.first_seen_at : now
      const ready = now - firstSeenAt >= check.durationMs
      if (!ready) {
        updates.push({
          key: check.key,
          value: {
            status: 'pending',
            first_seen_at: firstSeenAt,
            last_seen_at: now,
            last_sent_at: old?.last_sent_at ?? 0,
            last_value: check.value,
            message: check.message,
          },
        })
        continue
      }

      const shouldSend =
        !wasFiring || !old?.last_sent_at || now - old.last_sent_at >= config.cooldown_ms

      updates.push({
        key: check.key,
        message: shouldSend ? firingMessage(check, wasFiring) : undefined,
        markSentAt: shouldSend ? now : undefined,
        value: {
          status: 'firing',
          first_seen_at: firstSeenAt,
          last_seen_at: now,
          last_sent_at: old?.last_sent_at ?? 0,
          last_value: check.value,
          message: check.message,
        },
      })
      continue
    }

    updates.push({
      key: check.key,
      message: wasFiring ? resolvedMessage(check, old) : undefined,
      value: {
        status: 'ok',
        first_seen_at: old?.first_seen_at ?? now,
        last_seen_at: now,
        last_sent_at: wasFiring ? now : old?.last_sent_at ?? 0,
        last_value: check.value,
        message: check.message,
      },
    })
  }

  return updates
}

export function isAlertState(value: unknown): value is AlertState {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    (record.status === 'ok' || record.status === 'pending' || record.status === 'firing') &&
    typeof record.last_sent_at === 'number' &&
    typeof record.first_seen_at === 'number'
  )
}
