import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'hello-tool'

/** 注册前等待工具注册表就绪。 */
export const inject = ['tools']

/** 部署相关开关全部走 Config，禁止硬编码。 */
export interface Config {
  /** 问候语前缀，可在 cordis.yml 的 config 中覆盖。 */
  greeting: string
}

/** Schemastery 配置 schema；缺失必填项 loud fail。 */
export const Config: z<Config> = z.object({
  greeting: z.string().default('Hello from dsh plugin!'),
})

export function apply(ctx: Context, config: Config) {
  ctx.tools.register(defineTool({
    name: 'greet',
    description: 'Greet the named person.',
    parameters: {
      name: { type: 'string', required: true, description: 'Who to greet' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      // args 已按 parameters schema 校验并推导类型。
      return `${config.greeting}, ${args.name}!`
    },
  }))
}
