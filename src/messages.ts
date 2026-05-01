import type { AlertMessage, AlertState, AlertType } from './types'
import type { AlertCheck } from './rules'

export function firingMessage(check: AlertCheck, repeated: boolean): AlertMessage {
  return {
    title: `${repeated ? 'NodeGet Alert 提醒' : 'NodeGet Alert'}：${check.name}`,
    text: [
      `节点：${check.name}`,
      `UUID：${check.uuid}`,
      `类型：${alertTypeLabel(check.type)}`,
      `状态：触发中`,
      `当前值：${formatValue(check.value, check.type)}`,
      `阈值：${formatValue(check.threshold, check.type)}`,
      `详情：${check.message}`,
    ].join('\n'),
    severity: check.type === 'offline' ? 'critical' : 'warning',
  }
}

export function resolvedMessage(check: AlertCheck, old: AlertState): AlertMessage {
  return {
    title: `NodeGet Alert 恢复：${check.name}`,
    text: [
      `节点：${check.name}`,
      `UUID：${check.uuid}`,
      `类型：${alertTypeLabel(check.type)}`,
      `状态：已恢复`,
      `当前：${check.message}`,
      old.message ? `之前：${old.message}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    severity: 'resolved',
  }
}

function alertTypeLabel(type: AlertType): string {
  switch (type) {
    case 'offline':
      return '离线'
    case 'cpu':
      return 'CPU'
    case 'memory':
      return '内存'
    case 'disk':
      return '磁盘'
  }
}

function formatValue(value: number | undefined, type: AlertType): string {
  if (value == null || !Number.isFinite(value)) return '-'
  if (type === 'offline') return `${Math.round(value)}s`
  return `${value.toFixed(1)}%`
}
