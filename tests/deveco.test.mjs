import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { DevEcoAuthPlugin } from "../index.mjs"
import { readLocalDevecoToken } from "../src/local.mjs"

function encryptAesGcm(plainBuf, key) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv)
  const ciphertext = Buffer.concat([cipher.update(plainBuf), cipher.final()])
  return {
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  }
}

function makeFixtureDir(tokenValue = "test-deveco-access-token") {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "magpie-deveco-test-"))
  fs.mkdirSync(path.join(tmp, "data"), { recursive: true })
  fs.mkdirSync(path.join(tmp, "config", "keys"), { recursive: true })
  const kek = crypto.randomBytes(32)
  const dek = crypto.randomBytes(32)
  fs.writeFileSync(path.join(tmp, "config", "keys", "k1.bin"), kek)
  const encDek = encryptAesGcm(dek, kek)
  fs.writeFileSync(
    path.join(tmp, "config", "token.dek"),
    JSON.stringify({ kekId: "k1", iv: encDek.iv, authTag: encDek.authTag, encryptedDek: encDek.ciphertext }),
  )
  const encTok = encryptAesGcm(Buffer.from(tokenValue, "utf8"), dek)
  fs.writeFileSync(
    path.join(tmp, "data", "auth.json"),
    JSON.stringify({ deveco: { access: encTok, expires: Date.now() + 3600_000 } }),
  )
  return tmp
}

test("readLocalDevecoToken decrypts AES-256-GCM fixture", () => {
  const dir = makeFixtureDir("tok_abc_123")
  try {
    const res = readLocalDevecoToken({ homeDir: dir })
    assert.equal(res?.token, "tok_abc_123")
    assert.ok(res.expires > Date.now())
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("DevEcoAuthPlugin routes stream vs non-stream and injects headers", async () => {
  const dir = makeFixtureDir("tok_live_999")
  const seen = []
  const fakeFetch = async (url, init) => {
    seen.push({ url, headers: init.headers, body: init.body })
    return new Response(JSON.stringify({ id: "ok", choices: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
  try {
    const plugin = await DevEcoAuthPlugin({}, { fetchImpl: fakeFetch, localOverrides: { homeDir: dir } })
    const models = await plugin.provider.models()
    assert.ok(models["DeepSeek-V4.1-Flash-1017"])
    assert.ok(models["GLM-5.3"])

    const auto = await plugin.auth.methods[0].authorize()
    const authRes = await auto.callback()
    assert.equal(authRes.type, "success")
    assert.equal(authRes.refresh, "local")

    const loaded = await plugin.auth.loader(async () => authRes)
    await loaded.fetch("https://example.invalid/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "GLM-5.3", stream: false, messages: [] }),
    })
    await loaded.fetch("https://example.invalid/chat/completions", {
      method: "POST",
      body: JSON.stringify({ model: "GLM-5.3", stream: true, messages: [] }),
    })

    assert.equal(seen.length, 2)
    assert.match(seen[0].url, /\/no-stream\/chat\/completions$/)
    assert.match(seen[1].url, /\/chat\/completions$/)
    assert.equal(seen[0].headers.Authorization, "Bearer tok_live_999")
    assert.match(seen[0].headers["X-DevEco-Task"], /^msg_[0-9a-f]{16}$/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
