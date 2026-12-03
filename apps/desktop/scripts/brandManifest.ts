import { generateKeyPairSync } from "node:crypto";
import { existsSync, rm, writeAtomic } from "@toonflow/file";
import { join, resolve } from "node:path";
import { collectFileHashes, signManifest } from "@toonflow/server/brand";
import desktopConfig from "../../../electrobun.config";

/**
 * 品牌完整性清单工具。
 *   bun apps/desktop/scripts/brandManifest.ts keygen
 *       生成 Ed25519 密钥对：私钥妥善保管（环境变量 BRAND_SIGNING_KEY），公钥填入 brand.json 的 integrity.publicKey。
 *   bun apps/desktop/scripts/brandManifest.ts sign <XXX.app>
 *       对应用包内全部文件计算 SHA-256 并签名，写入 Contents/Resources/brand-manifest.json。
 *       须在 codesign 之前执行；修改 brand.json 的 integrity.mode 为 warn（仅记录）或 strict（校验失败拒绝启动）后生效。
 */
const [command, target] = process.argv.slice(2);

if (command === "keygen" && !target) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  console.log(`BRAND_SIGNING_KEY（私钥，不要提交）：\n${privateKey.export({ type: "pkcs8", format: "pem" }).toString()}\nintegrity.publicKey（公钥）：\n${publicKey.export({ type: "spki", format: "pem" }).toString()}`);
  process.exit(0);
}

if (command !== "sign" || !target) {
  console.error("用法：bun apps/desktop/scripts/brandManifest.ts <keygen | sign <XXX.app>>");
  process.exit(1);
}
const contents = target.endsWith(".app") ? resolve(target, "Contents") : resolve(target);
if (!existsSync(join(contents, "Info.plist"))) throw new Error(`未找到应用包：${target}`);
const privateKey = process.env.BRAND_SIGNING_KEY?.trim();
if (!privateKey) throw new Error("缺少 BRAND_SIGNING_KEY 环境变量（PKCS8 PEM 私钥）");

// 清单路径固定为 Contents/Resources/brand-manifest.json，与应用运行时的默认查找位置一致。
const output = join(contents, "Resources", "brand-manifest.json");
// 清单本身不参与哈希；重复签名时先移除旧清单。
if (existsSync(output)) await rm(output);
const files = collectFileHashes(contents);
const manifest = { version: 1 as const, identifier: desktopConfig.app.identifier, files, signature: signManifest(files, privateKey) };
await writeAtomic(output, JSON.stringify(manifest));
console.log(`已写入 ${output}：${Object.keys(files).length} 个文件`);
