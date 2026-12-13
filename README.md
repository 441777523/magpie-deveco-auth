# magpie-deveco-auth

Huawei **DevEco Code** (CodeGenie) native provider plugin for [Magpie](https://github.com/sabercomo/magpie).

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
