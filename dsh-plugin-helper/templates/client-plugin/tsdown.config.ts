/**
 * Standalone replica of the harness's internal `clientBundle` tsdown preset
 * (`packages/client/tsdown.client.ts`), which is NOT published. Keeping this
 * file in your own plugin is what lets a Web UI plugin be built outside the
 * deepseek-harness checkout.
 *
 * Two artifacts:
 * - `lib/index.js` — the node half the host Loader imports (plain ESM).
 * - `lib/client.js` — the browser half, a closure factory the web shell's
 *   module loader executes: `window.__ModuleLoader__.load({ id, factory })`.
 *   Externals are answered by the loader's frozen module table through the
 *   injected `require`; everything else must be inlined.
 *
 * There is deliberately no CSS pipeline here: the client half injects one
 * `<style data-plugin>` tag instead of using CSS Modules, so no `lightningcss`
 * dependency and no virtual-module plumbing are needed. (The repo itself
 * compiles `*.module.css` with lightningcss; that machinery is internal.)
 */
import { defineConfig } from 'tsdown'

/** Plugin id: MUST equal the package name — the loader keys the module table and the style tags by it. */
const ID = '@deepseek-ai/dsh-client-ui-hello'

/**
 * The shell's frozen module table. These resolve to the ONE shared instance the
 * shell already loaded, so they stay `external`; a `require()` the table cannot
 * answer throws when the factory runs. Mirrors `PLATFORM_MODULES` plus the
 * documented `dsh-client-runtime/client` exemption.
 *
 * Listing an entry you never import is harmless — `external` only applies to
 * real imports — so this stays as the authoritative table.
 */
const CLIENT_EXTERNALS: readonly string[] = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-web-react',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-attachment',
  '@deepseek-ai/dsh-client-schema-form',
  '@deepseek-ai/dsh-client-runtime/client',
]

const MODE = process.env.NODE_ENV ?? 'production'

export default defineConfig([
  {
    // Node half: the host Loader entry.
    name: ID,
    entry: ['src/index.ts'],
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: false,
    clean: false,
  },
  {
    // Browser half.
    name: `${ID}/client`,
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    // Types ship from tsc; dts here would wrap the banner/footer into .d.cts.
    dts: false,
    sourcemap: true,
    clean: false,
    external: [...CLIENT_EXTERNALS],
    // tsdown auto-externalizes package dependencies, but anything absent from
    // the module table MUST inline instead. The rule is exactly the table.
    noExternal: (id: string) => (CLIENT_EXTERNALS.includes(id) ? undefined : true),
    // A CJS browser output carries no `import.meta`, and bundled deps such as
    // zustand read both keys. Without these the factory throws at boot.
    define: {
      'process.env.NODE_ENV': JSON.stringify(MODE),
      'import.meta.env.MODE': JSON.stringify(MODE),
      'import.meta.env': JSON.stringify({ MODE }),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      // The closure-factory wrapper: all three pieces are required. The shell
      // runs the factory with its own `require` and reads back module.exports.
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(ID)}, factory: (require) => {`,
      footer: 'return module.exports; } });',
    },
  },
])
