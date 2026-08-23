#!/usr/bin/env node
/**
 * save_article.mjs — PlayWithAI 资源站 create-article 发文 API 调用脚本。
 *
 * 零依赖，Node >= 18。供 pwa-save-article skill 使用，也可独立运行。
 * 用法：
 *   node save_article.mjs --file payload.json [--dry-run] [--key pwai_…] [--url …] [--timeout 15000]
 *   cat payload.json | node save_article.mjs --stdin
 *
 * 密钥查找顺序：--key > 环境变量 PWAI_API_KEY > 项目 .env 的 PWAI_API_KEY。
 * 接口地址查找顺序：--url > PWAI_CREATE_ARTICLE_URL（env / .env）> 内置默认值。
 *
 * 退出码：0 成功；2 前置检查失败；3 本地参数校验失败；4 API 4xx；5 网络/5xx 错误。
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ENDPOINT =
  process.env.PWA_DEFAULT_ENDPOINT ??
  "https://zhjrfpuoiblhbstcpkcz.supabase.co/functions/v1/create-article";
const KEY_PATTERN = /^pwai_[0-9a-f]{64}$/;
const MAX_BODY_BYTES = 1_000_000;
const LIMITS = {
  kinds: ["original", "open-source", "tech", "practice"],
  statuses: ["draft", "published"],
  titleMin: 3,
  titleMax: 160,
  excerptMin: 12,
  excerptMax: 360,
  contentMax: 30_000,
  authorMax: 60,
  urlMax: 1000,
  tagMaxCount: 8,
  tagMaxLength: 50,
};

const KIND_LABELS = {
  original: "原创分享",
  "open-source": "开源项目",
  tech: "技术文章",
  practice: "实践案例",
};

// ---------------------------------------------------------------------------
// CLI 解析与帮助
// ---------------------------------------------------------------------------

function usage() {
  console.log(`save_article.mjs — PlayWithAI 发文 API 调用

用法:
  node save_article.mjs --file payload.json [选项]
  cat payload.json | node save_article.mjs --stdin

选项:
  --file <path>   从 JSON 文件读取请求体
  --stdin         从标准输入读取 JSON
  --key <key>     显式指定 API 密钥（默认读 PWAI_API_KEY 或项目 .env）
  --url <url>     覆盖接口地址（默认读 PWAI_CREATE_ARTICLE_URL 或内置默认值）
  --dry-run       只做本地校验，打印将发送的请求，不真正调用 API
  --timeout <ms>  请求超时，默认 20000
  --help          显示本帮助`);
}

function parseArgs(argv) {
  const args = { timeout: 20_000 };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case "--file":
      case "--key":
      case "--url":
      case "--timeout": {
        const value = argv[++i];
        if (!value) throw new Error(`${flag} 缺少参数值。`);
        args[flag.slice(2)] = value;
        break;
      }
      case "--stdin":
        args.stdin = true;
        break;
      case "--dry-run":
        args.dryRun = true;
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        throw new Error(`未知参数：${flag}`);
    }
  }
  return args;
}

// ---------------------------------------------------------------------------
// 前置检查：密钥与接口地址（支持项目 .env）
// ---------------------------------------------------------------------------

function loadDotEnv() {
  /** 从起点逐级向上找 .env，返回首个存在的路径。 */
  function findEnvFile(startDir) {
    let dir = resolve(startDir);
    while (true) {
      const candidate = join(dir, ".env");
      if (existsSync(candidate)) return candidate;
      const parent = dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  }
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  for (const start of [process.cwd(), scriptDir]) {
    const envPath = findEnvFile(start);
    if (!envPath) continue;
    try {
      const entries = {};
      for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq <= 0) continue;
        const key = trimmed.slice(0, eq).trim();
        let value = trimmed.slice(eq + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        entries[key] = value;
      }
      return { path: envPath, entries };
    } catch {
      // 读不了就当没有，继续走下一个起点
    }
  }
  return null;
}

function precheck(args) {
  const dotenv = loadDotEnv();
  const dotEntries = dotenv?.entries ?? {};
  const sourceOf = name => {
    if (args[name === "PWAI_API_KEY" ? "key" : "url"]) return "命令行参数";
    if (process.env[name]) return "环境变量";
    if (dotEntries[name]) return `.env (${dotenv.path})`;
    return null;
  };

  const keySource = sourceOf("PWAI_API_KEY");
  const apiKey =
    args.key ?? process.env.PWAI_API_KEY ?? dotEntries.PWAI_API_KEY ?? "";
  if (!apiKey) {
    console.error("[前置检查·失败] 未找到 API 密钥。");
    console.error(
      "  请在管理后台 /admin → API 密钥 创建密钥（明文只显示一次），然后："
    );
    console.error("    · 设置环境变量 PWAI_API_KEY，或");
    console.error("    · 写入项目 .env：PWAI_API_KEY=pwai_…，或");
    console.error("    · 调用时加 --key 参数。");
    return null;
  }
  if (!KEY_PATTERN.test(apiKey)) {
    console.error(
      `[前置检查·失败] 密钥格式不合法（来源：${keySource}）。期望形如 pwai_<64位十六进制>。`
    );
    return null;
  }

  const urlSource = sourceOf("PWAI_CREATE_ARTICLE_URL");
  const endpoint =
    args.url ??
    process.env.PWAI_CREATE_ARTICLE_URL ??
    dotEntries.PWAI_CREATE_ARTICLE_URL ??
    DEFAULT_ENDPOINT;

  return { apiKey, endpoint, keySource, urlSource };
}

// ---------------------------------------------------------------------------
// 本地参数校验（与服务端 validation.ts 规则一致）
// ---------------------------------------------------------------------------

function readString(source, keys) {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string") return value;
  }
  return undefined;
}

function validateHttpUrl(field, raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { value: null };
  if (value.length > LIMITS.urlMax)
    return { error: `${field} 最长 ${LIMITS.urlMax} 个字符。` };
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: `${field} 必须是合法的 URL。` };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { error: `${field} 仅支持 http(s) 协议。` };
  }
  return { value };
}

function validatePayload(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, errors: ["请求体必须是 JSON 对象。"] };
  }
  const errors = [];

  const kind = typeof body.kind === "string" ? body.kind : undefined;
  if (!kind || !LIMITS.kinds.includes(kind)) {
    errors.push(`kind 必须是 ${LIMITS.kinds.join(" / ")} 之一。`);
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) {
    errors.push(`title 必须为 ${LIMITS.titleMin}-${LIMITS.titleMax} 个字符。`);
  }

  const excerpt = (readString(body, ["excerpt", "description"]) ?? "").trim();
  if (
    excerpt.length < LIMITS.excerptMin ||
    excerpt.length > LIMITS.excerptMax
  ) {
    errors.push(
      `excerpt（描述）必须为 ${LIMITS.excerptMin}-${LIMITS.excerptMax} 个字符。`
    );
  }

  const contentMd = readString(body, ["contentMd", "content"]) ?? "";
  if (contentMd.length > LIMITS.contentMax) {
    errors.push(`contentMd 最长 ${LIMITS.contentMax} 个字符。`);
  }

  const github = validateHttpUrl("githubUrl", body.githubUrl);
  if (github.error) errors.push(github.error);
  const external = validateHttpUrl("externalUrl", body.externalUrl);
  if (external.error) errors.push(external.error);
  const cover = validateHttpUrl("coverUrl", body.coverUrl);
  if (cover.error) errors.push(cover.error);

  if (!contentMd.trim() && !github.value && !external.value) {
    errors.push(
      "正文为空时，请至少提供内容（Markdown）、GitHub 链接或外链 URL 中的一项。"
    );
  }

  const author = (readString(body, ["author"]) ?? "").trim();
  if (author.length > LIMITS.authorMax) {
    errors.push(`author 最长 ${LIMITS.authorMax} 个字符。`);
  }

  const rawTags = body.tags ?? body.tagSlugs;
  const tags = [];
  if (rawTags !== undefined) {
    if (!Array.isArray(rawTags)) {
      errors.push("tags 必须是字符串数组。");
    } else {
      for (const entry of rawTags) {
        if (typeof entry !== "string") {
          errors.push("tags 必须是字符串数组。");
          break;
        }
        const slug = entry.trim().toLowerCase();
        if (!slug) continue;
        if (slug.length > LIMITS.tagMaxLength || !/^[a-z0-9-]+$/.test(slug)) {
          errors.push(
            `标签「${entry}」仅支持小写字母、数字和中划线，且不超过 ${LIMITS.tagMaxLength} 个字符。`
          );
          break;
        }
        if (!tags.includes(slug)) tags.push(slug);
      }
      if (tags.length > LIMITS.tagMaxCount) {
        errors.push(`tags 最多 ${LIMITS.tagMaxCount} 个。`);
      }
    }
  }

  const status = (readString(body, ["status"]) ?? "draft").trim();
  if (!LIMITS.statuses.includes(status)) {
    errors.push('status 必须是 "draft" 或 "published"。');
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      kind,
      title,
      excerpt,
      contentMd,
      githubUrl: kind === "open-source" ? github.value : null,
      externalUrl: external.value,
      coverUrl: cover.value,
      author: author || null,
      tags,
      status,
    },
  };
}

// ---------------------------------------------------------------------------
// 输入读取、执行与结果反馈
// ---------------------------------------------------------------------------

function readJsonInput(args) {
  if (args.file) {
    const path = resolve(args.file);
    if (!existsSync(path)) throw new Error(`文件不存在：${path}`);
    return JSON.parse(readFileSync(path, "utf8"));
  }
  if (args.stdin) {
    return JSON.parse(readFileSync(0, "utf8"));
  }
  throw new Error(
    "缺少输入：请使用 --file <path> 或 --stdin 提供 JSON 请求体。"
  );
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[用法错误] ${error.message}\n`);
    usage();
    process.exit(2);
  }
  if (args.help) {
    usage();
    process.exit(0);
  }

  // --- 前置检查 -------------------------------------------------------------
  const pre = precheck(args);
  if (!pre) process.exit(2);
  console.log(
    `[前置检查·通过] 密钥来源：${pre.keySource}；接口地址${args.url ? "(命令行覆盖)" : ""}：${pre.endpoint}`
  );

  // --- 读取并校验参数 --------------------------------------------------------
  let body;
  try {
    body = readJsonInput(args);
  } catch (error) {
    console.error(`[参数构造·失败] 无法读取 JSON 输入：${error.message}`);
    process.exit(3);
  }

  const result = validatePayload(body);
  if (!result.ok) {
    console.error("[本地校验·失败] 参数不符合服务端要求：");
    for (const message of result.errors) console.error(`  · ${message}`);
    process.exit(3);
  }
  const payload = result.payload;

  const serialized = JSON.stringify(payload);
  if (serialized.length > MAX_BODY_BYTES) {
    console.error(
      `[本地校验·失败] 序列化后请求体约 ${(serialized.length / 1024 / 1024).toFixed(2)} MB，超过服务端 1 MB 上限。`
    );
    process.exit(3);
  }

  console.log(
    `[参数就绪] 栏目=${KIND_LABELS[payload.kind]}(${payload.kind})｜标题=《${payload.title}》｜状态=${payload.status}｜正文字数=${payload.contentMd.length}｜标签=[${payload.tags.join(", ") || "无"}]`
  );

  if (args.dryRun) {
    console.log("[干跑模式] 校验通过，未发送请求。将发送的请求体：");
    console.log(serialized);
    process.exit(0);
  }

  // --- 调用 API --------------------------------------------------------------
  let response;
  try {
    response = await fetch(pre.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${pre.apiKey}`,
        "Content-Type": "application/json",
      },
      body: serialized,
      signal: AbortSignal.timeout(Number(args.timeout) || 20_000),
    });
  } catch (error) {
    console.error(
      `[网络错误] 请求失败：${error?.cause?.code ?? error.name}: ${error.message}`
    );
    console.error(
      "请检查网络连通性与接口地址后重试（注意不要盲目重试写操作）。"
    );
    process.exit(5);
  }

  let resultBody;
  try {
    resultBody = await response.json();
  } catch {
    resultBody = null;
  }

  // --- 反馈结果 ---------------------------------------------------------------
  if (!response.ok) {
    console.error(`[API 错误] HTTP ${response.status}`);
    if (resultBody?.details?.length) {
      console.error("校验详情：");
      for (const detail of resultBody.details) console.error(`  · ${detail}`);
    } else if (resultBody?.error) {
      console.error(`  ${resultBody.error}`);
    }
    if (response.status === 401) {
      console.error(
        "提示：密钥无效或已删除，请到 /admin → API 密钥 确认后重建。"
      );
    } else if (response.status === 429) {
      console.error("提示：触发限流（约 30 次/分钟），等待约 1 分钟后再试。");
    }
    process.exit(response.status >= 500 ? 5 : 4);
  }

  console.log("[成功] 文章已创建：");
  console.log(JSON.stringify(resultBody, null, 2));
  const summary = [
    `id=${resultBody.id}`,
    `slug=${resultBody.slug}`,
    `栏目=${KIND_LABELS[resultBody.kind] ?? resultBody.kind}`,
    `状态=${resultBody.status}`,
  ];
  if (resultBody.tagsIgnored?.length) {
    summary.push(
      `未生效标签(不在标签目录)=${resultBody.tagsIgnored.join(", ")}`
    );
  }
  console.log(summary.join("｜"));
  process.exit(0);
}

main().catch(error => {
  console.error(`[未知错误] ${error?.stack ?? error}`);
  process.exit(5);
});
