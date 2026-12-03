import { createHash, sign, verify } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "@toonflow/file";
import { dirname, join, relative, resolve } from "node:path";

/**
 * 品牌完整性清单：对发行包内全部文件计算 SHA-256，并以 Ed25519 私钥签名。
 * 清单位于包内 Resources/brand-manifest.json，路径以清单所在目录的上一级为根。
 */
export type brandManifest = { version: 1; identifier: string; files: Record<string, string>; signature: string };
export type integrityResult =
  | { mode: "off" | "warn" | "strict"; ok: true; files?: number }
  | { mode: "warn" | "strict"; ok: false; reason: string; detail?: string[] };

export function manifestPath() {
  return process.env.TOONFLOW_BRAND_MANIFEST?.trim() || resolve(import.meta.dir, "../../brand-manifest.json");
}

export function collectFileHashes(root: string, excludedNames: string[] = []): Record<string, string> {
  const files: Record<string, string> = {};
  const skip = new Set([...excludedNames, "Info.plist", "brand-manifest.json"]);
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.name === "_CodeSignature" || skip.has(entry.name)) continue;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files[relative(root, path)] = createHash("sha256").update(readFileSync(path)).digest("hex");
    }
  };
  walk(root);
  return files;
}

function canonical(files: Record<string, string>) {
  return Buffer.from(JSON.stringify(Object.keys(files).sort().map(key => [key, files[key]])));
}

export function signManifest(files: Record<string, string>, privateKey: string) {
  return sign(null, canonical(files), privateKey).toString("base64");
}

export function verifySignature(files: Record<string, string>, signature: string, publicKey: string) {
  try {
    return verify(null, canonical(files), publicKey, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

export async function verifyIntegrity(options: { mode: string; publicKey: string }): Promise<integrityResult> {
  const { mode, publicKey } = options;
  if (mode === "off") return { mode: "off", ok: true };
  const fail = (reason: string, detail?: string[]): integrityResult => ({ mode: mode as "warn" | "strict", ok: false, reason, detail });
  const path = manifestPath();
  if (!publicKey) return fail("public_key_missing");
  if (!existsSync(path)) return fail("manifest_missing");
  let manifest: brandManifest;
  try {
    manifest = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fail("manifest_invalid");
  }
  if (manifest?.version !== 1 || typeof manifest.files !== "object" || typeof manifest.signature !== "string") return fail("manifest_invalid");
  const root = resolve(dirname(path), "..");
  const files = collectFileHashes(root);
  if (!verifySignature(manifest.files, manifest.signature, publicKey)) return fail("signature_invalid");
  const keys = new Set([...Object.keys(files), ...Object.keys(manifest.files)]);
  const changed = [...keys].filter(key => files[key] !== manifest.files[key]).sort();
  return changed.length ? fail("files_mismatch", changed.slice(0, 50)) : { mode: mode as "warn" | "strict", ok: true, files: Object.keys(files).length };
}
