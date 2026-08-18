# one-click-deploy

可移植的本地项目公网发布 skill，支持 Surge 和 Cloudflare Pages。它不依赖特定 Agent、用户或安装目录。

## 安装后使用

如果安装器已将入口加入 `PATH`：

```bash
one-click-deploy ./dist
one-click-deploy ./dist --provider cf-pages --name my-site
```

如果入口未加入 `PATH`，将 `<skill-dir>` 替换为安装器实际返回的 skill 根目录：

```bash
bash <skill-dir>/scripts/one-click-deploy.sh ./dist
```

安装后检查：

```bash
bash <skill-dir>/scripts/one-click-deploy.sh --help
```

入口脚本会相对于自身位置加载 provider 脚本，因此可以从任意工作目录调用。

## Cloudflare Pages

优先使用 Wrangler OAuth：

```bash
wrangler login
wrangler whoami
one-click-deploy ./dist --provider cf-pages --name my-site
```

远程或无图形界面环境可以使用 API Token：

```bash
export CLOUDFLARE_API_TOKEN='your-token'
export CLOUDFLARE_ACCOUNT_ID='your-account-id'
wrangler whoami
```

Token 不要发送给 Agent、提交 Git、写入脚本或普通配置文件。只有显式传入 `--install` 才会通过 npm 安装 Wrangler。

```bash
one-click-deploy ./dist --provider cf-pages --name my-site --install
```

发布已有静态目录：

```bash
one-click-deploy ./dist --provider cf-pages --name my-site --output-dir dist
```

Cloudflare provider 不自动 build、不创建 GitHub、不修改 DNS。`--domain` 只输出 Pages Custom Domains 配置提示。默认会验证 HTTPS URL；使用 `--no-verify` 可跳过验证；使用 `--dry-run` 可只检查而不上传。

相关文档：

- [创建 API Token](https://dash.cloudflare.com/profile/api-tokens)
- [API Token 权限说明](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)
- [Cloudflare API Token 指南](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
- [Cloudflare Dashboard](https://dash.cloudflare.com/)

## Surge

```bash
one-click-deploy ./dist --provider surge --domain my-site.surge.sh
```

需要预先完成 `surge login`。缺少 Surge CLI 时，只有显式传入 `--install` 才会通过 npm 安装：

```bash
one-click-deploy ./dist --provider surge --install
```

## 目录结构

```text
one-click-deploy/
├── SKILL.md
├── README.md
├── metadata.json
└── scripts/
    ├── one-click-deploy.sh
    ├── deploy-surge.sh
    └── deploy-cloudflare-pages.sh
```

完整参数、安全边界、依赖和退出码请参阅 [`SKILL.md`](./SKILL.md)。
