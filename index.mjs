import crypto from "node:crypto"
import {
  buildStaticModels,
  CHAT_TIMEOUT_MS,
  CLIENT_HEADER,
  DEFAULT_EXPIRES_MS,
  ICON,
  NPM,
  PROVIDER,
  PROVIDER_NAME,
  UPSTREAM_BASE,
  USER_AGENT,
} from "./src/constants.mjs"
import { readLocalDevecoToken, readLocalDevecoTokenAsync } from "./src/local.mjs"

function jsonResponse(status, obj, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  })
}

function makeAbortSignal(timeoutMs, callerSignal) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
  const onAbort = () => ac.abort(callerSignal?.reason)
  if (callerSignal) {
    if (callerSignal.aborted) ac.abort(callerSignal.reason)
    else callerSignal.addEventListener("abort", onAbort, { once: true })
  }
  return {
    signal: ac.signal,
    cleanup() {
      clearTimeout(timer)
      if (callerSignal) callerSignal.removeEventListener("abort", onAbort)
    },
  }
}

export const _internal = { readLocalDevecoToken, buildStaticModels }

export const DevEcoAuthPlugin = async ({ client } = {}, options = {}) => {
  const fetchImpl = typeof options?.fetchImpl === "function" ? options.fetchImpl : fetch
  const localOverrides = options?.localOverrides || {}

  const log = (message, level = "info") => {
    try {
      client?.app?.log?.({ service: PROVIDER, level, message })
    } catch {}
  }

  const resolveActiveToken = async (auth, forceRefresh = false) => {
    const isLocal = auth?.refresh === "local" || auth?.metadata?.mode === "local"
    if (isLocal) {
      let local = null
      try {
        local = await readLocalDevecoTokenAsync({ ...localOverrides, tryRefresh: forceRefresh, force: forceRefresh })
      } catch (e) {
        log(`readLocalDevecoToken error: ${e?.message ?? e}`, "warn")
      }
      if (local && !forceRefresh && local.expires && Date.now() > local.expires - 60_000) {
        try {
          local = (await readLocalDevecoTokenAsync({ ...localOverrides, tryRefresh: true, force: true })) || local
        } catch {}
      }
      if (local?.token) return local.token
    }
    const fallback = String(auth?.access || auth?.key || "").trim()
    return fallback || null
  }

  return {
    config: async (cfg) => {
      cfg.provider ??= {}
      cfg.provider[PROVIDER] ??= {
        name: PROVIDER_NAME,
        npm: NPM,
        api: UPSTREAM_BASE,
        models: buildStaticModels(),
      }
    },

    auth: {
      provider: PROVIDER,
      name: PROVIDER_NAME,
      icon: ICON,

      methods: [
        {
          type: "oauth",
          label: "自动导入本机 DevEco Code 登录态（零配置，自动刷新）",
          authorize: async () => ({
            url: "",
            instructions: "正在自动读取并解密本机 DevEco Code CLI 登录凭证（不会打开浏览器）。",
            method: "auto",
            opened: true,
            callback: async () => {
              let local
              try {
                local = readLocalDevecoToken(localOverrides)
              } catch (e) {
                return { type: "failed", error: `解密本机 DevEco Code 凭证失败：${e?.message ?? e}` }
              }
              if (!local?.token) {
                return {
                  type: "failed",
                  error: "未检测到本机 DevEco Code 登录态，请先运行 deveco auth login 并完成华为开发者实名认证。",
                }
              }
              return {
                type: "success",
                access: local.token,
                refresh: "local",
                expires: local.expires || Date.now() + DEFAULT_EXPIRES_MS,
                accountId: "DevEco Local",
              }
            },
          }),
        },
        {
          type: "api",
          label: "粘贴 DevEco Bearer Token（免客户端）",
          prompts: [
            {
              type: "password",
              key: "token",
              message: "DevEco Code Bearer Token",
              placeholder: "eyJ...",
              validate: (v) => (String(v ?? "").trim() ? undefined : "请输入有效的 Bearer Token"),
            },
            {
              type: "text",
              key: "note",
              message: "备注名（可选）",
              placeholder: "例如 DevEco 账号",
              required: false,
              validate: () => undefined,
            },
          ],
          authorize: async (inputs) => {
            const token = String(inputs?.token ?? "").replace(/^Bearer\s+/i, "").trim()
            if (!token) return { type: "failed", error: "Token 不能为空" }
            const note = String(inputs?.note ?? "").trim()
            return {
              type: "success",
              access: token,
              refresh: "",
              expires: Date.now() + DEFAULT_EXPIRES_MS,
              accountId: note || `DevEco ${token.slice(-6)}`,
            }
          },
        },
      ],

      same(a, b) {
        if (!a || !b) return false
        if (a.refresh === "local" && b.refresh === "local") return true
        return String(a.access || "") === String(b.access || "")
      },

      async loader(getAuth) {
        const auth = await getAuth()
        if (!auth) return {}

        return {
          baseURL: UPSTREAM_BASE,
          apiKey: "deveco-managed",
          async fetch(input, init) {
            const freshAuth = await getAuth()
            const token = await resolveActiveToken(freshAuth, false)
            if (!token) {
              return jsonResponse(
                401,
                { error: { message: "Missing DevEco auth token; run deveco auth login or sign in again", type: "authentication_error" } },
                { "X-Magpie-Sign-In": "expired" },
              )
            }

            const request = input instanceof Request ? new Request(input, init) : null
            const rawUrl =
              typeof input === "string" ? input : input instanceof URL ? input.toString() : (request?.url ?? "")
            const method = (init?.method ?? request?.method ?? "POST").toUpperCase()
            const callerSignal = init?.signal ?? request?.signal ?? null
            const { signal, cleanup } = makeAbortSignal(CHAT_TIMEOUT_MS, callerSignal)

            let bodyText = ""
            const rawBody = request ? request.body : init?.body
            if (rawBody != null) {
              bodyText = typeof rawBody === "string" ? rawBody : await new Response(rawBody).text()
            }

            let targetUrl = rawUrl
            if (method === "POST" && rawUrl.includes("/chat/completions")) {
              let isStream = true
              try {
                const parsed = JSON.parse(bodyText)
                isStream = parsed?.stream === true
              } catch {}
              targetUrl = isStream
                ? `${UPSTREAM_BASE}/chat/completions`
                : `${UPSTREAM_BASE}/no-stream/chat/completions`
            }

            const doRequest = (tok) =>
              fetchImpl(targetUrl, {
                method,
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${tok}`,
                  "X-DevEco-Task": `msg_${crypto.randomBytes(8).toString("hex")}`,
                  "x-deveco-client": CLIENT_HEADER,
                  "User-Agent": USER_AGENT,
                },
                body: method === "GET" || method === "HEAD" ? undefined : bodyText || undefined,
                signal,
              })

            try {
              let upstreamRes = await doRequest(token)
              if (upstreamRes.status === 401 && freshAuth?.refresh === "local") {
                const refreshed = await resolveActiveToken(freshAuth, true)
                if (refreshed && refreshed !== token) {
                  upstreamRes = await doRequest(refreshed)
                }
              }
              if (upstreamRes.status === 401) {
                const headers = new Headers(upstreamRes.headers)
                headers.set("X-Magpie-Sign-In", "expired")
                return new Response(upstreamRes.body, { status: upstreamRes.status, statusText: upstreamRes.statusText, headers })
              }
              return upstreamRes
            } finally {
              cleanup()
            }
          },
        }
      },
    },

    provider: {
      id: PROVIDER,
      name: PROVIDER_NAME,
      async models() {
        return buildStaticModels()
      },
    },
  }
}

export default DevEcoAuthPlugin
