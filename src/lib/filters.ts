import { useEffect } from "react";
import {
  buildIssuerIndex,
  getIssuerOptions,
  issuerMatches,
  organizations,
  statusLabels,
  types,
} from "./data";
import type { Card } from "./types";

export type RegionSelection = {
  kind: "all" | "region" | "province" | "issuer";
  region?: string;
  province?: string;
  issuer?: string;
};

const CHINA_PROVINCE_SLUGS: Record<string, string> = {
  安徽: "Anhui",
  北京: "Beijing",
  重庆: "Chongqing",
  福建: "Fujian",
  甘肃: "Gansu",
  广东: "Guangdong",
  广西: "Guangxi",
  贵州: "Guizhou",
  海南: "Hainan",
  河北: "Hebei",
  黑龙江: "Heilongjiang",
  河南: "Henan",
  湖北: "Hubei",
  湖南: "Hunan",
  内蒙古: "Inner Mongolia",
  江苏: "Jiangsu",
  江西: "Jiangxi",
  吉林: "Jilin",
  辽宁: "Liaoning",
  宁夏: "Ningxia",
  青海: "Qinghai",
  陕西: "Shaanxi",
  山东: "Shandong",
  上海: "Shanghai",
  山西: "Shanxi",
  四川: "Sichuan",
  天津: "Tianjin",
  西藏: "Tibet",
  新疆: "Xinjiang",
  云南: "Yunnan",
  浙江: "Zhejiang",
  香港: "Hong Kong",
  澳门: "Macao",
  台湾: "Taiwan",
};

const CHINA_PROVINCES_BY_SLUG = Object.fromEntries(
  Object.entries(CHINA_PROVINCE_SLUGS).map(([name, slug]) => [slug, name]),
);

function provinceSlug(province: string) {
  return CHINA_PROVINCE_SLUGS[province] || province;
}

function provinceFromSlug(slug: string) {
  return CHINA_PROVINCES_BY_SLUG[slug] || "";
}

export type CardFilterValues = {
  query: string;
  organization: string;
  type: string;
  status?: string;
  issuer: string;
  issuerTag: string;
  region: RegionSelection;
  includeSubIssuers: boolean;
  bankName: string;
};

function cardSearchText(card: Card) {
  return [
    card.name,
    card.bin,
    card.issuer,
    card.bankNativeName,
    card.bankEnglishName,
    card.organization,
    card.tier,
    card.type,
    card.status,
    statusLabels[card.status || ""],
    card.binOverlay,
    ...(card.binOverlays || []),
    card.region,
    card.province,
  ]
    .join(" ")
    .toLowerCase();
}

export function cardMatchesFilters(
  cards: Card[],
  card: Card,
  filters: CardFilterValues,
  issuerIndex = buildIssuerIndex(cards),
) {
  const { region } = filters;
  const bankName = filters.bankName.trim().toLowerCase();
  const matchesBankName =
    !bankName ||
    [card.bankNativeName, card.bankEnglishName, card.bankKey, card.issuer]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(bankName));
  const matchesRegion =
    region.kind === "all" ||
    (region.kind === "region" && card.region === region.region) ||
    (region.kind === "province" &&
      card.region === "CN" &&
      card.province === region.province) ||
    (region.kind === "issuer" &&
      card.region === region.region &&
      (!region.province || card.province === region.province) &&
      issuerMatches(
        cards,
        card,
        region.issuer || "all",
        issuerIndex,
        filters.includeSubIssuers,
      ));
  return (
    (!filters.query || cardSearchText(card).includes(filters.query.toLowerCase())) &&
    (filters.organization === "all" ||
      card.organization === filters.organization) &&
    (filters.type === "all" || card.type === filters.type) &&
    (!filters.status ||
      filters.status === "all" ||
      card.status === filters.status) &&
    (filters.issuerTag === "all" || card.bankTag === filters.issuerTag) &&
    (filters.issuer === "all" ||
      issuerMatches(
        cards,
        card,
        filters.issuer,
        issuerIndex,
        filters.includeSubIssuers,
      )) &&
    matchesBankName &&
    matchesRegion
  );
}

export type CardFilterDimension =
  | "issuer"
  | "region"
  | "organization"
  | "type"
  | "status";

/** Cards that could still match if the given filter dimension were reset. */
export function getPotentialFilterCards(
  cards: Card[],
  filters: CardFilterValues,
  dimension: CardFilterDimension,
  issuerIndex = buildIssuerIndex(cards),
) {
  const candidateFilters: CardFilterValues = {
    ...filters,
    issuer: dimension === "issuer" ? "all" : filters.issuer,
    issuerTag: dimension === "issuer" ? "all" : filters.issuerTag,
    region: dimension === "region" ? { kind: "all" } : filters.region,
    organization: dimension === "organization" ? "all" : filters.organization,
    type: dimension === "type" ? "all" : filters.type,
    status: dimension === "status" ? "all" : filters.status,
  };
  return cards.filter((card) =>
    cardMatchesFilters(cards, card, candidateFilters, issuerIndex),
  );
}

export function parseRegionSelection(value: string): RegionSelection {
  const parts = value.split(":");
  const region = parts[0] || "";
  if (!/^[A-Za-z]{2}$/.test(region)) return { kind: "all" };
  const rest = parts.slice(1);
  if (region === "CN") {
    const province = provinceFromSlug(rest[0] || "");
    if (!province) return { kind: "all" };
    if (rest.length === 1) return { kind: "province", region, province };
    return {
      kind: "issuer",
      region,
      province,
      issuer: rest.slice(1).join(":"),
    };
  }
  if (rest.length)
    return { kind: "issuer", region, province: "", issuer: rest.join(":") };
  return { kind: "region", region };
}

export function readFiltersFromUrl(
  overrides: Partial<CardFilterValues> = {},
): CardFilterValues {
  const params = new URLSearchParams(location.search);
  const issuerQuery = params.get("issuer") || "all";
  const organization = params.get("organization") || "";
  const type = params.get("type") || "";
  const status = params.get("status") || "";
  return {
    query: params.get("search") || "",
    organization: organizations.includes(organization) ? organization : "all",
    type: types.includes(type) ? type : "all",
    status: Object.prototype.hasOwnProperty.call(statusLabels, status)
      ? status
      : "all",
    issuer: issuerQuery.startsWith("bank:") ? issuerQuery.slice(5) : "all",
    issuerTag: issuerQuery.startsWith("tag:") ? issuerQuery.slice(4) : "all",
    region: parseRegionSelection(params.get("region") || "all"),
    includeSubIssuers: params.get("includeSubIssuers") === "1",
    bankName: params.get("bankName") || "",
    ...overrides,
  };
}

export function buildFilterSearch(filters: CardFilterValues) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("search", filters.query.trim());
  if (filters.issuer !== "all") params.set("issuer", `bank:${filters.issuer}`);
  else if (filters.issuerTag !== "all")
    params.set("issuer", `tag:${filters.issuerTag}`);
  if (filters.organization !== "all")
    params.set("organization", filters.organization);
  const { region } = filters;
  if (region.kind === "region" && region.region)
    params.set("region", region.region);
  if (region.kind === "province" && region.province)
    params.set("region", `CN:${provinceSlug(region.province)}`);
  if (region.kind === "issuer" && region.region && region.issuer)
    params.set(
      "region",
      `${region.region}:${
        region.region === "CN" && region.province
          ? `${provinceSlug(region.province)}:`
          : ""
      }${region.issuer}`,
    );
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.status && filters.status !== "all")
    params.set("status", filters.status);
  if (filters.includeSubIssuers) params.set("includeSubIssuers", "1");
  if (filters.bankName.trim()) params.set("bankName", filters.bankName.trim());
  return params;
}

export type ExtraFilterParams = Record<string, string | number | undefined>;

/** Mirror the current filter state into the address bar without a reload. */
export function useFilterUrlSync(
  filters: CardFilterValues,
  extras: ExtraFilterParams = {},
) {
  const extrasKey = JSON.stringify(extras);
  useEffect(() => {
    const params = buildFilterSearch(filters);
    Object.entries(JSON.parse(extrasKey) as ExtraFilterParams).forEach(
      ([key, value]) => {
        if (value === undefined || value === "") return;
        params.set(key, String(value));
      },
    );
    const query = params.toString();
    const next = `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
    const current = `${location.pathname}${location.search}${location.hash}`;
    if (current !== next) history.replaceState(null, "", next);
  }, [filters, extrasKey]);
}

export function filterOptionLists(
  cards: Card[],
  filters: CardFilterValues,
  issuerIndex = buildIssuerIndex(cards),
) {
  // Keep selected filters visible while the user types a search query.
  // Options are built without the query so a search that happens to exclude
  // the selected issuer/region/type cannot reset the control labels.
  const optionFilters =
    filters.query || filters.bankName
      ? { ...filters, query: "", bankName: "" }
      : filters;
  const potential = (dimension: CardFilterDimension) =>
    getPotentialFilterCards(cards, optionFilters, dimension, issuerIndex);
  const organizationCards = potential("organization");
  const typeCards = potential("type");
  const statusCards = potential("status");
  return {
    issuerOptions: getIssuerOptions(potential("issuer")),
    regionCards: potential("region"),
    organizationOptions: organizations.filter((organization) =>
      organizationCards.some((card) => card.organization === organization),
    ),
    typeOptions: types.filter((type) =>
      typeCards.some((card) => card.type === type),
    ),
    statusOptions: Object.keys(statusLabels).filter((status) =>
      statusCards.some((card) => card.status === status),
    ),
  };
}
