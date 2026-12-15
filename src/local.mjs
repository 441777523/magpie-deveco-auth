import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { execFile, execFileSync } from "node:child_process"

let refreshInFlight = null
const tokenCache = new Map() // authFile -> { at, value }
const TOKEN_CACHE_TTL_MS = 10_000

export function decryptAesGcm(obj, key) {
  if (!obj || typeof obj !== "object") {
    throw new Error("Invalid encrypted payload")
  }
  const iv = Buffer.from(obj.iv, "base64")
  const authTag = Buffer.from(obj.authTag, "base64")
  const cipherText = Buffer.from(obj.ciphertext || obj.encryptedDek, "base64")
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(cipherText), decipher.final()])
}

export function resolveDevecoPaths(overrides = {}) {
  const home = overrides.homeDir || process.env.DEVECO_HOME || ""
  const userHome = overrides.userHome || os.homedir()

  const candidates = []
  if (overrides.authFile || overrides.dekFile || overrides.keysDir) {
    candidates.push({
      authFile: overrides.authFile || path.join(home || userHome, "data", "auth.json"),
      dekFile: overrides.dekFile || path.join(home || userHome, "config", "token.dek"),
      keysDir: overrides.keysDir || path.join(home || userHome, "config", "keys"),
    })
  }
  if (home) {
    candidates.push({
      authFile: path.join(home, "data", "auth.json"),
      dekFile: path.join(home, "config", "token.dek"),
      keysDir: path.join(home, "config", "keys"),
    })
  }
  // Standard XDG / DevEco Code CLI layout (~/.local/share/deveco & ~/.config/deveco)
  candidates.push({
    authFile: path.join(userHome, ".local", "share", "deveco", "auth.json"),
    dekFile: path.join(userHome, ".config", "deveco", "token.dek"),
    keysDir: path.join(userHome, ".config", "deveco", "keys"),
  })

  for (const c of candidates) {
    if (fs.existsSync(c.authFile) && fs.existsSync(c.dekFile)) {
      return c
    }
  }
  return candidates[0]
}

export function resolveDevecoBinary(overrides = {}) {
  if (overrides.binary && fs.existsSync(overrides.binary)) return overrides.binary
  if (process.env.DEVECO_EXE && fs.existsSync(process.env.DEVECO_EXE)) return process.env.DEVECO_EXE

  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean)
  const names = process.platform === "win32" ? ["deveco.exe", "deveco.cmd"] : ["deveco"]
  for (const dir of pathDirs) {
    for (const name of names) {
      const fp = path.join(dir, name)
      if (fs.existsSync(fp)) return fp
    }
  }
  return null
}

export function refreshLocalDevecoToken(overrides = {}) {
  const bin = resolveDevecoBinary(overrides)
  if (!bin) return false
  try {
    const isCmd = process.platform === "win32" && /\.cmd$/i.test(bin)
    if (isCmd) {
      execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${bin}" models deveco`], {
        timeout: 15_000,
        stdio: "ignore",
        windowsHide: true,
      })
    } else {
      execFileSync(bin, ["models", "deveco"], {
        timeout: 15_000,
        stdio: "ignore",
        windowsHide: true,
      })
    }
    return true
  } catch {
    return false
  }
}

export function refreshLocalDevecoTokenAsync(overrides = {}) {
  if (refreshInFlight) return refreshInFlight
  const bin = resolveDevecoBinary(overrides)
  if (!bin) return Promise.resolve(false)
  refreshInFlight = new Promise((resolve) => {
    const isCmd = process.platform === "win32" && /\.cmd$/i.test(bin)
    const cmd = isCmd ? process.env.ComSpec || "cmd.exe" : bin
    const args = isCmd ? ["/d", "/s", "/c", `"${bin}" models deveco`] : ["models", "deveco"]
    execFile(cmd, args, { timeout: 15_000, windowsHide: true }, (err) => {
      resolve(!err)
    })
  }).finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}

export async function readLocalDevecoTokenAsync(options = {}) {
  const { tryRefresh = false, force = false, ...overrides } = options
  const paths = resolveDevecoPaths(overrides)
  if (!tryRefresh && !force && paths?.authFile) {
    const hit = tokenCache.get(paths.authFile)
    if (hit && Date.now() - hit.at < TOKEN_CACHE_TTL_MS) return hit.value
  }
  if (tryRefresh) {
    await refreshLocalDevecoTokenAsync(overrides)
  }
  const result = readLocalDevecoToken({ ...overrides, tryRefresh: false })
  if (result && paths?.authFile) {
    tokenCache.set(paths.authFile, { at: Date.now(), value: result })
  }
  return result
}

export function readLocalDevecoToken(options = {}) {
  const { tryRefresh = false, ...overrides } = options
  if (tryRefresh) {
    refreshLocalDevecoToken(overrides)
  }
  const { authFile, dekFile, keysDir } = resolveDevecoPaths(overrides)
  if (!fs.existsSync(authFile) || !fs.existsSync(dekFile)) {
    return null
  }
  const dekObj = JSON.parse(fs.readFileSync(dekFile, "utf8"))
  const kekPath = path.join(keysDir, `${dekObj.kekId}.bin`)
  if (!fs.existsSync(kekPath)) {
    return null
  }
  const kek = fs.readFileSync(kekPath)
  const dek = decryptAesGcm(dekObj, kek)
  const authRoot = JSON.parse(fs.readFileSync(authFile, "utf8"))
  const entry = authRoot?.deveco
  if (!entry?.access) return null
  const token = decryptAesGcm(entry.access, dek).toString("utf8").trim()
  if (!token) return null
  return {
    token,
    expires: Number(entry.expires) || 0,
    authFile,
  }
}
