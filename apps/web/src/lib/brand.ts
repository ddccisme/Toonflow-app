import { computed } from "vue";
import { settings } from "@/stores/settings";

export type brandFeature = "update" | "telemetry" | "cloudAccount" | "pluginMarket" | "explore" | "sponsor";

/** 品牌公开配置：由 vite define 在构建时内联，不含任何密钥。 */
export const brand = import.meta.env.brand as unknown as {
  name: string;
  nameEn: string;
  website: string;
  copyright: string;
  links: { tutorial: string; feedback: string };
  upstream: { name: string; repository: string; license: string };
  features: Record<brandFeature, boolean>;
};

export function brandFeatureEnabled(feature: brandFeature) {
  return brand.features[feature] === true;
}

/** 服务端实际生效的供应商锁定状态，随设置接口下发。 */
export const brandProviderLocked = computed(() => {
  const status = settings.value.brandProvider as { locked?: unknown } | undefined;
  return status?.locked === true;
});
