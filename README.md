# magpie-deveco-auth

[![SoftSky 全球 AI 羊毛网](https://img.shields.io/badge/SoftSky%20%E5%85%A8%E7%90%83%E7%BE%8A%E6%AF%9B%E7%BD%91-6172%2B%20%E5%85%8D%E8%B4%B9%20AI%2F%E4%BA%91%E8%B5%84%E6%BA%90-ff6b00?style=flat-square&logo=cloudflare&logoColor=white)](https://wool.softsky.site/?sort=new)

> 🔥 **全球免费 AI & 云资源雷达**：[**SoftSky · 全球 AI & 云全免费资源雷达**](https://wool.softsky.site/?sort=new) —— 实时聚合全球 **6,172+** 条有效免费 AI 大模型 API、免绑卡额度、免费生图生视频、永久免费 VPS/GPU 与域名资源，每 10 分钟自动更新与去重质检！

Huawei **DevEco Code** (CodeGenie) native provider plugin for [Magpie](https://github.com/yetone/magpie).

No external bridge server, no local port, no startup scripts — Magpie loads this plugin directly and decrypts your local DevEco Code OAuth session on demand.

## Features

- **Zero-config local OAuth import**: Automatically locates `~/.local/share/deveco/auth.json` + `~/.config/deveco/token.dek` (or `$DEVECO_HOME`) and decrypts the AES-256-GCM token.
- **Automatic token refresh**: When the token is near expiry or returns `401`, invokes local `deveco models deveco` to refresh and retries once.
- **Stream & non-stream routing**: Automatically routes `stream: true` to `/chat/completions` and `stream: false` to `/no-stream/chat/completions`.
- **Manual Bearer Token sign-in**: Also supports pasting a Bearer token directly without installing the CLI.

## Included Models

- `DeepSeek-V4.1-Flash-1017` (1M context / 128K output)
- `GLM-5.3` (170K context / 32K output)
- `Qwen3_5_397B_A17B_w8a8_single` (32K context / 8K output)

## Installation

Add `magpie-deveco-auth@latest` in Magpie **Plugins**, or add to `~/.config/magpie/plugins.json`:

```json
{
  "plugins": [
    { "spec": "magpie-deveco-auth@latest" }
  ]
}
```

Then sign in under **Providers → DevEco Code** using **自动导入本机 DevEco Code 登录态**.

## Optional Environment Variables

- `DEVECO_HOME`: Custom DevEco data/config root (expects `<DEVECO_HOME>/data/auth.json` and `<DEVECO_HOME>/config/token.dek`).
- `DEVECO_EXE`: Explicit path to `deveco.exe` / `deveco` binary for automatic refresh.
- `DEVECO_UPSTREAM`: Custom upstream base URL.

## License

AGPL-3.0-only
