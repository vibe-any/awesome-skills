import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'

export const name = 'example-policy'

/** 部署相关开关全部走 Config，禁止硬编码。 */
export interface Config {
  /** 命中名单的工具调用在 tools/pre-execute 直接拒绝。 */
  denyList: string[]
}

export const Config: z<Config> = z.object({
  denyList: z.array(z.string()).default([]),
})

export function apply(ctx: Context, config: Config) {
  // tools/pre-execute 是 waterfall：必须 next() 委托，返回而不调用 = 短路裁决。
  // 其他事件按 @mode 选择：emit 观察、parallel 并行、serial 顺序 + 返回值。
  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    if (config.denyList.includes(exec.name)) {
      return { kind: 'deny', reason: `Denied by policy: ${exec.name}` }
    }
    return next()
  })
}
