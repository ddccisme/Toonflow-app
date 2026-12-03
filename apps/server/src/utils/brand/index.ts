import { existsSync, readFileSync } from "@toonflow/file";
import { resolve } from "node:path";
import brandJson from "../../../../../brand.json" with { type: "json" };
import { verifyIntegrity, type integrityResult } from "./integrity.ts";

type brandLocal = { provider?: { locked?: boolean; language?: Record<string, unknown>; media?: Record<string, unknown> } };

/**
 * 密钥不进仓库：brand.json 提供公开配置，brand.local.json（已 gitignore）在构建或运行时覆盖供应商密钥等字段。
 * 查找顺序：TOONFLOW_BRAND_LOCAL 环境变量 → 仓库根目录（开发）→ 打包产物同级目录（桌面 Resources / build/server）。
 */
function readLocal(): brandLocal {
  const candidates = [process.env.TOONFLOW_BRAND_LOCAL, resolve(import.meta.dir, "../../../../../brand.local.json"), resolve(import.meta.dir, "../brand.local.json")]
    .filter((path): path is string => !!path?.trim());
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      return JSON.parse(readFileSync(path, "utf8")) as brandLocal;
    } catch {
      console.error("品牌本地配置无法解析，已忽略：", path);
      return {};
    }
  }
  return {};
}

const local = readLocal();
const defaults = brandJson.provider;
const language = { ...defaults.language, ...local.provider?.language };

export const brand = {
  ...brandJson,
  provider: {
    // 未填 apiUrl 视为未配置，避免锁死后没有任何可用模型。
    locked: local.provider?.locked ?? defaults.locked,
    language: typeof language.apiUrl === "string" && language.apiUrl ? language : null,
    media: { ...defaults.media, ...local.provider?.media },
  },
};

type brandSettings = Record<string, unknown>;

/**
 * 供应商锁定：只保留品牌预设的语言与媒体供应商，忽略其他来源的改动。
 * 返回是否发生了改写，由调用方决定是否落盘。
 */
export function applyBrandProviders(settings: brandSettings): boolean {
  const { locked, language, media } = brand.provider;
  if (!locked) return false;
  const next = { customProviders: language ? [language] : [], mediaProviderConfigs: media, toonflowAccount: null, toonflowProvider: null };
  if (Object.entries(next).every(([key, value]) => JSON.stringify(settings[key]) === JSON.stringify(value))) return false;
  Object.assign(settings, next);
  return true;
}

/** 供接口下发给前端的状态，不包含密钥。 */
export function brandProviderStatus() {
  return { locked: brand.provider.locked, languageConfigured: !!brand.provider.language, mediaConfigured: Object.keys(brand.provider.media).length > 0 };
}

let integrityStatus: integrityResult | undefined;

/**
 * 品牌完整性校验：off 不校验；warn 仅记录；strict 校验失败时抛错阻止启动。
 * manifest 不存在或公钥未配置都视为失败，避免误以为已受保护。
 */
export async function verifyBrandIntegrity(): Promise<integrityResult> {
  if (integrityStatus) return integrityStatus;
  const { mode, publicKey } = brand.integrity;
  const result = await verifyIntegrity({ mode, publicKey });
  integrityStatus = result;
  return result;
}

export function brandIntegrityStatus() {
  return integrityStatus;
}
