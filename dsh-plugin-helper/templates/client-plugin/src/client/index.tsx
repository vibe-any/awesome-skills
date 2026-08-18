/**
 * Browser half of the plugin, reached through `exports["./client"]`.
 *
 * Zero `@deepseek-ai` dependencies: every service this plugin touches is typed
 * STRUCTURALLY (only the members actually used), so the package builds without
 * resolving unpublished harness packages and cannot drift out of sync with a
 * registry version. `react` is the one real import, and the shell answers it
 * from its frozen platform module table. Copy real signatures from the
 * harness checkout's `packages/client/<pkg>/src` when you need more members —
 * but only the ones you use.
 *
 * Two other hard rules of this plane:
 * 1. **plugin → plugin value imports are forbidden** (the repo's purity gate
 *    rejects them and the module table cannot answer them). Collaborate through
 *    injected services; `import type` is erased and therefore fine.
 * 2. Registrations are effects: `ctx.effect()`'s disposer is what makes hot
 *    reload leave no residue.
 */
import { useSyncExternalStore } from 'react'

/** The slot registry surface this plugin touches. */
interface SlotsLike {
  /**
   * Run `register` once the named slot is declared.
   * @param slot - target slot key.
   * @param register - contributes the entry; its return value is the disposer.
   */
  inject(slot: string, register: () => unknown): unknown
  /**
   * Contribute one entry.
   * @param meta - entry metadata (`name`, plus `id`/`order` for a list slot).
   * @param component - the React component rendered in the slot.
   */
  register(meta: Record<string, unknown>, component: unknown): () => void
}

/** The client cordis context surface this plugin touches. */
interface HelloClientContext {
  effect(callback: () => () => void, label?: string): void
  slots: SlotsLike
}

/** Plugin id: keep it equal to the package name (the loader keys by it). */
const ID = '@deepseek-ai/dsh-client-ui-hello'

/**
 * Styles ride ONE injected tag rather than CSS Modules, which keeps the build
 * free of a CSS pipeline. The loader removes `style[data-plugin]` tags owned by
 * this plugin on unload. Colours come from the shell's design tokens so the
 * surface follows the active theme and skins.
 */
const CSS = `
.hello-badge {
  position: fixed; right: 16px; bottom: 16px; z-index: 50;
  padding: 6px 12px; border-radius: 999px; pointer-events: auto;
  font-size: 12px;
  background: var(--dsw-alias-bg-elevated, #fff);
  color: var(--dsw-alias-text-primary, #1a202c);
  border: 1px solid var(--dsw-alias-border-default, rgba(0,0,0,.12));
}
`

/** Inject the stylesheet; returns its disposer. */
function installStyles(): () => void {
  const tag = document.createElement('style')
  tag.dataset['plugin'] = ID
  tag.dataset['pluginCss'] = `${ID}/styles`
  tag.textContent = CSS
  document.head.appendChild(tag)
  return () => { tag.remove() }
}

/**
 * Plugin-local shared state. Surfaces registered from this one `apply` share a
 * plain observable — no cordis service is needed for that, and even a
 * DOM-mounted React root can subscribe to the same object. `getSnapshot` must
 * return the SAME reference while nothing changed, so replace the snapshot
 * whole instead of mutating it.
 */
class HelloModel {
  private state = { clicks: 0 }
  private readonly listeners = new Set<() => void>()

  readonly getSnapshot = () => this.state
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  bump(): void {
    this.state = { clicks: this.state.clicks + 1 }
    for (const listener of [...this.listeners]) listener()
  }
}

/** Services required, by cordis SERVICE name (package.json's `dsh.client.inject` lists PACKAGE names — different table). */
export const inject = ['slots']

/**
 * Client plugin body.
 * @param ctx - client root context.
 */
export function apply(ctx: HelloClientContext): void {
  const model = new HelloModel()

  ctx.effect(() => installStyles(), 'client-ui-hello: styles')

  // `shell.overlay` is the frame's documented additive seat for a plugin's own
  // frame-wide surface: a fresh `id` joins the shipped entries instead of
  // replacing them. The layer is click-through, so the entry opts back in via
  // `pointer-events: auto` above.
  ctx.effect(() => {
    const dispose = ctx.slots.inject('shell.overlay', () => ctx.slots.register(
      { name: 'shell.overlay', id: 'hello-badge', order: 50 },
      function HelloBadge() {
        const state = useSyncExternalStore(model.subscribe, model.getSnapshot)
        return (
          <button type="button" className="hello-badge" onClick={() => { model.bump() }}>
            Hello ({state.clicks})
          </button>
        )
      },
    ))
    return () => { if (typeof dispose === 'function') (dispose as () => void)() }
  }, 'client-ui-hello: overlay badge')
}
