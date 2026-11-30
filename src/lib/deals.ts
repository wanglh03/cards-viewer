export type DealType = "organization" | "bank";
export type ActivityArea = "domestic" | "overseas" | "specific";

export type Deal = {
  id: number;
  type: DealType;
  title: string;
  description: string;
  deadline: string;
  cardIssuanceRegions: string[];
  activityArea: ActivityArea;
  activityRegions: string[];
  url: string;
  iconUrl: string;
  bank: string;
  bankName: string;
  bankLogoUrl: string;
  organizations: string[];
  cardTypes: string[];
  createdAt: string;
  updatedAt: string;
};

export type DealInput = Omit<Deal, "id" | "createdAt" | "updatedAt">;

export const DEAL_ORGANIZATIONS = [
  "Mastercard",
  "VISA",
  "AMEX",
  "Discover",
  "UnionPay",
  "JCB",
  "China T-Union",
  "RAILPLUS",
] as const;

export const DEAL_CARD_TYPES = [
  "Debit",
  "Credit",
  "Prepaid",
  "Transit",
] as const;

export const DEAL_CARD_TYPE_LABELS: Record<string, string> = {
  Debit: "借记卡",
  Credit: "信用卡",
  Prepaid: "预付卡",
  Transit: "交通卡",
};

export const DEAL_TYPE_LABELS: Record<DealType, string> = {
  organization: "卡组织活动",
  bank: "银行活动",
};

export const ACTIVITY_AREA_LABELS: Record<ActivityArea, string> = {
  domestic: "本土",
  overseas: "境外",
  specific: "指定",
};

export type RegionOption = { value: string; label: string };

export const DEAL_REGIONS: RegionOption[] = [
  { value: "CN", label: "中国大陆" },
  { value: "HK", label: "香港" },
  { value: "MO", label: "澳门" },
  { value: "TW", label: "台湾" },
  { value: "JP", label: "日本" },
  { value: "KR", label: "韩国" },
  { value: "SG", label: "新加坡" },
  { value: "MY", label: "马来西亚" },
  { value: "TH", label: "泰国" },
  { value: "VN", label: "越南" },
  { value: "PH", label: "菲律宾" },
  { value: "ID", label: "印度尼西亚" },
  { value: "IN", label: "印度" },
  { value: "AE", label: "阿联酋" },
  { value: "SA", label: "沙特阿拉伯" },
  { value: "TR", label: "土耳其" },
  { value: "GB", label: "英国" },
  { value: "FR", label: "法国" },
  { value: "DE", label: "德国" },
  { value: "IT", label: "意大利" },
  { value: "ES", label: "西班牙" },
  { value: "NL", label: "荷兰" },
  { value: "CH", label: "瑞士" },
  { value: "SE", label: "瑞典" },
  { value: "NO", label: "挪威" },
  { value: "DK", label: "丹麦" },
  { value: "PL", label: "波兰" },
  { value: "RU", label: "俄罗斯" },
  { value: "US", label: "美国" },
  { value: "CA", label: "加拿大" },
  { value: "MX", label: "墨西哥" },
  { value: "BR", label: "巴西" },
  { value: "AR", label: "阿根廷" },
  { value: "AU", label: "澳大利亚" },
  { value: "NZ", label: "新西兰" },
  { value: "ZA", label: "南非" },
  { value: "EG", label: "埃及" },
  { value: "NG", label: "尼日利亚" },
  { value: "KE", label: "肯尼亚" },
  { value: "OTHER", label: "其他地区" },
];

export const DEAL_REGION_LABELS = Object.fromEntries(
  DEAL_REGIONS.map((region) => [region.value, region.label]),
) as Record<string, string>;

export const DEAL_REGION_CODES = new Set(DEAL_REGIONS.map((r) => r.value));

export function emptyDealInput(type: DealType = "organization"): DealInput {
  return {
    type,
    title: "",
    description: "",
    deadline: "",
    cardIssuanceRegions: [],
    activityArea: "domestic",
    activityRegions: [],
    url: "",
    iconUrl: "",
    bank: "",
    bankName: "",
    bankLogoUrl: "",
    organizations: [],
    cardTypes: [],
  };
}

export function regionLabels(values: string[]) {
  if (!values.length) return "全部地区";
  return values.map((value) => DEAL_REGION_LABELS[value] || value).join("、");
}

const REGION_INPUT_ALIASES: Record<string, string> = {
  ...Object.fromEntries(
    DEAL_REGIONS.map((region) => [region.label, region.value]),
  ),
  中国: "CN",
  大陆: "CN",
  内地: "CN",
  香港: "HK",
  澳门: "MO",
  台湾: "TW",
  美国: "US",
  英国: "GB",
  日本: "JP",
};

export function parseRegionInput(value: string) {
  const tokens = value
    .split(/[，,、;；\s]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (
    tokens.some((token) => ["全部", "不限", "全部地区"].includes(token))
  )
    return [];
  const result: string[] = [];
  tokens.forEach((token) => {
    const code =
      REGION_INPUT_ALIASES[token] ||
      DEAL_REGION_LABELS[token] ||
      (DEAL_REGION_CODES.has(token.toUpperCase()) ? token.toUpperCase() : "");
    if (code && !result.includes(code)) result.push(code);
  });
  return result;
}

export function activityAreaText(deal: Deal) {
  if (deal.activityArea !== "specific")
    return ACTIVITY_AREA_LABELS[deal.activityArea];
  return deal.activityRegions.length
    ? `指定：${regionLabels(deal.activityRegions)}`
    : "指定";
}

export function isPastDeadline(deadline: string) {
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`);
  return !Number.isNaN(end.getTime()) && end.getTime() < Date.now();
}
