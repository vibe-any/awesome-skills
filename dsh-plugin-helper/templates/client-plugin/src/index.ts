/**
 * Host half of a Web UI plugin. A pure UI plugin has no host behavior — the
 * empty `apply` exists so the package becomes a host Loader entry, which is
 * what makes `dsh-client-modules` discover the package's `dsh.client`
 * declaration and serve the browser half at `/plugins/<id>/client.js`.
 * A package that is NOT a host Loader entry is never scanned, so the
 * cordis.patch.yml row is mandatory even with an empty apply.
 *
 * Need the browser half to read or write host data (files, processes, any Node
 * capability)? Do NOT reach for `ctx.remote` — that Typert BFF is assembled
 * inside the harness repo and an external plugin cannot extend it. Register an
 * HTTP route here instead and `fetch` it from the browser half:
 *
 *   interface WebServerLike {
 *     register(route: {
 *       kind: 'exact' | 'prefix'
 *       path: string
 *       handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
 *     }): () => void
 *   }
 *   interface HostContext {
 *     inject(services: string[], callback: (scoped: HostContext) => void): void
 *     effect(callback: () => () => void, label?: string): void
 *     webServer: WebServerLike
 *   }
 *
 *   export function apply(ctx: HostContext): void {
 *     ctx.inject(['webServer'], (host) => {
 *       host.effect(() => host.webServer.register({ … }), 'my-plugin: http routes')
 *     })
 *   }
 *
 * `register` throws on a duplicate (kind, path), so it MUST ride `ctx.effect`
 * or the next reload of this plugin fails. Every write route needs an
 * Origin/Host same-origin check, a body-size cap, and its own path-segment
 * validation; these endpoints run as the user.
 */

export const name = 'client-ui-hello'

/** Host plugin body — no host-side behavior for this surface plugin. */
export function apply(): void {}
