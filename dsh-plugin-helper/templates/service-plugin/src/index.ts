import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'

export interface Config {
  /** 问候语前缀，可在 cordis.yml 的 config 中覆盖。 */
  greeting: string
}

// 服务键的类型由**提供方**声明合并，消费者 import 本包后即可用 `ctx.greeting`。
declare module '@deepseek-ai/cordis' {
  interface Context {
    greeting: GreetingService
  }
}

/**
 * 示例服务：向 context 声明 `ctx.greeting`。
 * 消费者插件通过 `inject: ['greeting']` 等待就绪后使用。
 */
export class GreetingService extends Service {
  static Config: z<Config> = z.object({
    greeting: z.string().default('Hello'),
  })

  private readonly greeting: string

  // Config 有必填字段时不给 config 默认值：schemastery 已在装配时填好 default。
  constructor(ctx: Context, config: Config) {
    super(ctx, 'greeting')
    this.greeting = config.greeting
  }

  greet(name: string): string {
    return `${this.greeting}, ${name}!`
  }
}

export default GreetingService
