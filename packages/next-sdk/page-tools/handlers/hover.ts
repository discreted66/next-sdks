import { waitForDomSettled, detectVisibleTooltips } from '../utils/dom'
import type { ActionContext } from '../context'

export async function handleHover(args: any, ctx: ActionContext) {
  if (args.index === undefined) return ctx.errContent('悬浮结果: 缺少元素索引')
  const el = ctx.getRefMap().get(args.index)
  if (!el) return ctx.refreshOnStaleRef('悬浮', args.index)

  // 若 ref 指向 shadow host，解析其内部真正的可交互元素
  let targetEl = el as HTMLElement
  if (el.shadowRoot && !(el instanceof HTMLButtonElement) && !(el instanceof HTMLAnchorElement)) {
    const innerClickable = el.shadowRoot.querySelector(
      'button, a, [role="button"], [role="link"]'
    ) as HTMLElement | null
    if (innerClickable) {
      targetEl = innerClickable
    }
  }

  // 获取元素中心坐标，用于生成符合真实指针位置的事件
  const rect = targetEl.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2

  // 派发 hover 事件序列：pointer + mouse，覆盖主流框架（Angular/React/Vue）的 hover 监听
  const eventSequence: Array<{ type: string; bubbles: boolean; usePointer: boolean }> = [
    { type: 'pointerenter', bubbles: false, usePointer: true },
    { type: 'pointerover', bubbles: true, usePointer: true },
    { type: 'pointermove', bubbles: true, usePointer: true },
    { type: 'mouseenter', bubbles: false, usePointer: false },
    { type: 'mouseover', bubbles: true, usePointer: false },
    { type: 'mousemove', bubbles: true, usePointer: false },
  ]

  for (const { type, bubbles, usePointer } of eventSequence) {
    const EventClass = usePointer ? PointerEvent : MouseEvent
    targetEl.dispatchEvent(new EventClass(type, {
      bubbles,
      cancelable: true,
      view: window,
      clientX: cx,
      clientY: cy,
    }))
  }

  // 等待框架异步插入 tooltip / 悬浮菜单等内容稳定
  await waitForDomSettled()

  // 检测 hover 后出现的 tooltip
  const tooltipInfo = detectVisibleTooltips()

  // 构建局部上下文：不重建完整 A11y 树，从现有 refMap 中提取 hover 目标附近的有 ref 的元素
  // 这样 AI 无需再调 browserState 即可继续操作附近的元素
  const refMap = ctx.getRefMap()
  const parts: string[] = []

  if (tooltipInfo) {
    parts.push(tooltipInfo.trim())
  } else {
    parts.push('未检测到新的浮层提示。')
  }

  // 从 refMap 反向查找 hover 元素及附近元素（父级、兄弟）的 ref
  const nearby: string[] = []
  const parent = el.parentElement
  for (const [ref, refEl] of refMap) {
    if (refEl === el) {
      // hover 目标自身
      continue
    }
    // 同父级的兄弟元素（跳过 hover 目标自身）
    if (parent && parent.contains(refEl) && refEl !== el) {
      const tag = refEl.tagName.toLowerCase()
      const role = refEl.getAttribute('role') || ''
      const text = (refEl.textContent || '').trim().replace(/\s+/g, ' ').substring(0, 40)
      nearby.push(`#${ref} <${tag}${role ? ` role="${role}"` : ''}> "${text}"`)
    }
  }

  parts.push(`悬浮目标 #${args.index} 索引未变化，可继续操作。`)
  if (nearby.length > 0) {
    parts.push(`[附近元素] ${nearby.slice(0, 8).join(' | ')}`)
  }

  return { content: [{ type: 'text', text: parts.join('\n') }] }
}
