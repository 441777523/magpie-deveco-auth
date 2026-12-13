export const PROVIDER = "deveco"
export const PROVIDER_NAME = "DevEco Code"
export const NPM = "@ai-sdk/openai-compatible"

export const UPSTREAM_BASE = (
  process.env.DEVECO_UPSTREAM || "https://cn.devecostudio.huawei.com/sse/codeGenie/maas/v2"
).replace(/\/+$/, "")

export const CLIENT_HEADER = "deveco-code@0.3.1-stable"
export const USER_AGENT = "deveco/0.3.1-stable"
export const CHAT_TIMEOUT_MS = 600_000
export const DEFAULT_EXPIRES_MS = 30 * 24 * 60 * 60 * 1000

export const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%230a59f7'/%3E%3Cstop offset='100%25' stop-color='%231d4ed8'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Ctext x='32' y='41' font-size='24' font-weight='700' text-anchor='middle' fill='white' font-family='sans-serif'%3EDE%3C/text%3E%3C/svg%3E"

export const STATIC_MODELS = [
  {
    id: "DeepSeek-V4.1-Flash-1017",
    name: "DeepSeek V4.1 Flash 1017",
    context: 1_048_576,
    output: 131_072,
    reasoning: true,
    vision: false,
    toolCall: true,
  },
  {
    id: "GLM-5.3",
    name: "GLM 5.3",
    context: 170_000,
    output: 32_000,
    reasoning: true,
    vision: false,
    toolCall: true,
  },
  {
    id: "Qwen3_5_397B_A17B_w8a8_single",
    name: "Qwen3.5 397B A17B",
    context: 32_768,
    output: 8_192,
    reasoning: true,
    vision: false,
    toolCall: true,
  },
]

export function buildStaticModels() {
  const out = {}
  for (const m of STATIC_MODELS) {
    out[m.id] = {
      id: m.id,
      name: m.name,
      api: {
        id: m.id,
        url: UPSTREAM_BASE,
        npm: NPM,
      },
      status: "active",
      limit: {
        context: m.context,
        output: m.output,
      },
      capabilities: {
        temperature: true,
        reasoning: m.reasoning,
        attachment: m.vision,
        toolcall: m.toolCall,
        input: { text: true, image: m.vision, audio: false, video: false, pdf: false },
        output: { text: true, image: false, audio: false, video: false, pdf: false },
        interleaved: false,
      },
      variants: {},
      free: false,
    }
  }
  return out
}
