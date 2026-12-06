import {
  DEAL_CARD_TYPES,
  DEAL_ORGANIZATIONS,
  DEAL_REGION_CODES,
  type ActivityArea,
  type Deal,
  type DealInput,
} from "../src/lib/deals";

const CDN_ORIGIN = "https://cards-cdn.gtbro.vip";
const SHORT_LINKS_URL = `${CDN_ORIGIN}/config/short-links.json`;
const SHORT_LINKS_CACHE_MS = 300_000;
type ShortLinks = Record<string, string>;
let shortLinksCache: { at: number; links: ShortLinks } | null = null;
const DEALS_KEY = "deals/v1.json";

async function loadShortLinks(): Promise<ShortLinks> {
  if (shortLinksCache && Date.now() - shortLinksCache.at < SHORT_LINKS_CACHE_MS) {
    return shortLinksCache.links;
  }
  try {
    const response = await fetch(SHORT_LINKS_URL, {
      headers: { accept: "application/json" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!response.ok) {
      throw new Error(`短链配置请求失败（${response.status}）`);
    }
    const payload = (await response.json()) as unknown;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("短链配置格式错误");
    }
    const links: ShortLinks = {};
    Object.entries(payload as Record<string, unknown>).forEach(([key, value]) => {
      if (typeof value === "string" && value) links[key] = value;
    });
    if (!Object.keys(links).length) throw new Error("短链配置为空");
    shortLinksCache = { at: Date.now(), links };
    return links;
  } catch (error) {
    if (shortLinksCache) return shortLinksCache.links;
    throw error;
  }
}
const DEALS_COOKIE = "cards_deals_editor";
const DEALS_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const DEALS_SESSION_MESSAGE = "cards-viewer-deals-editor-v1";

type DealsEnv = Env & {
  DEALS: R2Bucket;
  DEALS_PIN?: string;
};

type DealStore = {
  nextId: number;
  deals: Deal[];
};

const JSON_PROXY_URLS = new Map(
  [
    "gallery",
    "bin",
    "withdrawal",
    "my",
    "wallet",
    "collection",
    "credit",
    "myissuers",
  ].map((page) => [`/json/${page}.json`, `${CDN_ORIGIN}/json/${page}.json`]),
);
function corsHeaders(): Headers {
  return new Headers({
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET, HEAD, OPTIONS",
    "access-control-allow-origin": "*",
  });
}

async function proxyResponse(
  request: Request,
  sourceUrl: string,
  cacheControl: string,
): Promise<Response> {
  const upstream = await fetch(sourceUrl, {
    method: request.method,
  });
  const headers = new Headers(upstream.headers);
  corsHeaders().forEach((value, key) => headers.set(key, value));
  headers.set("cache-control", cacheControl);
  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

function methodNotAllowed() {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { Allow: "GET, HEAD, OPTIONS" },
  });
}

function apiHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("cache-control", "no-store");
  headers.set("content-type", "application/json; charset=utf-8");
  return headers;
}

function apiJson(data: unknown, status = 200, extra?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: apiHeaders(extra),
  });
}

function apiError(status: number, message: string) {
  return apiJson({ error: message }, status);
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function sessionToken(pin: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(DEALS_SESSION_MESSAGE),
  );
  return base64Url(new Uint8Array(signature));
}

function cookieValue(request: Request, name: string) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

async function isDealsEditor(request: Request, env: DealsEnv) {
  if (!env.DEALS_PIN) return false;
  const value = cookieValue(request, DEALS_COOKIE);
  if (!value) return false;
  return value === (await sessionToken(env.DEALS_PIN));
}

function dealsCookie(request: Request, token: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${DEALS_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === new URL(request.url).origin;
}

function asString(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function stringArray(value: unknown, allowed: Set<string>, maxItems: number) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => allowed.has(item)),
    ),
  ].slice(0, maxItems);
}

function validateDealInput(value: unknown): DealInput | string {
  if (!value || typeof value !== "object") return "活动数据格式不正确。";
  const input = value as Record<string, unknown>;
  const type =
    input.type === "bank"
      ? "bank"
      : input.type === "organization"
        ? "organization"
        : "";
  if (!type) return "活动类型不正确。";

  const title = asString(input.title, 120);
  if (!title) return "请填写活动标题。";

  const registration =
    input.registration === "not_required" ? "not_required" : "required";

  const deadline = asString(input.deadline, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return "请填写有效的截止日期。";
  if (Number.isNaN(new Date(`${deadline}T00:00:00`).getTime()))
    return "请填写有效的截止日期。";

  const activityArea =
    input.activityArea === "domestic" ||
    input.activityArea === "overseas" ||
    input.activityArea === "specific"
      ? (input.activityArea as ActivityArea)
      : "";
  if (!activityArea) return "请选择活动地区。";

  const activityRegions = stringArray(
    input.activityRegions,
    DEAL_REGION_CODES,
    60,
  );
  if (activityArea === "specific" && !activityRegions.length)
    return "指定境外活动至少选择一个地区。";

  const organizations = stringArray(
    input.organizations,
    new Set<string>(DEAL_ORGANIZATIONS),
    10,
  );
  if (type === "organization" && organizations.length < 1)
    return "卡组织活动至少需要选择一个卡组织。";

  const cardTypes = stringArray(
    input.cardTypes,
    new Set<string>(DEAL_CARD_TYPES),
    DEAL_CARD_TYPES.length,
  );
  const rawIssuance = Array.isArray(input.cardIssuanceRegions)
    ? input.cardIssuanceRegions
    : typeof input.cardIssuanceRegions === "string"
      ? [input.cardIssuanceRegions]
      : [];
  const cardIssuanceRegions = [
    ...new Set(
      rawIssuance
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);

  const bank = type === "bank" ? asString(input.bank, 160) : "";
  const bankName = type === "bank" ? asString(input.bankName, 120) : "";
  if (type === "bank" && (!bank || !bankName)) return "银行活动需要选择银行。";
  const bankLogoUrl = type === "bank" ? asString(input.bankLogoUrl, 2000) : "";
  if (bankLogoUrl && !/^https?:\/\//i.test(bankLogoUrl))
    return "银行 logo 地址不正确。";

  const url = asString(input.url, 2000);
  if (url && !/^https?:\/\//i.test(url) && !url.startsWith("/"))
    return "活动跳转地址需要是 http(s) 链接或站内路径。";

  const iconUrl = asString(input.iconUrl, 2000);
  if (iconUrl && !/^https?:\/\//i.test(iconUrl))
    return "活动图标需要是 http(s) 外站图片地址。";

  return {
    type,
    title,
    description: asString(input.description, 5000),
    registration,
    deadline,
    activityArea,
    activityRegions: activityArea === "specific" ? activityRegions : [],
    cardIssuanceRegions,
    organizations,
    cardTypes,
    bank,
    bankName,
    bankLogoUrl,
    url,
    iconUrl,
  };
}

async function readDealStore(env: DealsEnv): Promise<DealStore> {
  const object = await env.DEALS.get(DEALS_KEY);
  if (!object) return { nextId: 1, deals: [] };
  try {
    const data = (await object.json()) as Partial<DealStore>;
    const deals = Array.isArray(data.deals)
      ? data.deals.map((deal) => ({
          ...deal,
          registration:
            deal.registration === "not_required" ? "not_required" : "required",
          iconUrl: typeof deal.iconUrl === "string" ? deal.iconUrl : "",
          bankLogoUrl:
            typeof deal.bankLogoUrl === "string" ? deal.bankLogoUrl : "",
        }))
      : [];
    return {
      nextId:
        typeof data.nextId === "number" && data.nextId > 0
          ? data.nextId
          : deals.reduce((max, deal) => Math.max(max, deal.id), 0) + 1,
      deals,
    };
  } catch {
    return { nextId: 1, deals: [] };
  }
}

async function writeDealStore(env: DealsEnv, store: DealStore) {
  await env.DEALS.put(DEALS_KEY, JSON.stringify(store), {
    httpMetadata: { contentType: "application/json" },
  });
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function serveDealPage(
  request: Request,
  env: DealsEnv,
  id: number,
): Promise<Response> {
  const indexRequest = new Request(new URL("/", request.url), {
    method: "GET",
    headers: request.headers,
  });
  const assetResponse = await env.ASSETS.fetch(indexRequest);
  if (!assetResponse.ok) return assetResponse;

  try {
    const store = await readDealStore(env);
    const deal = store.deals.find((item) => item.id === id);
    if (!deal) return assetResponse;

    let html = await assetResponse.text();
    const title = `${deal.title} · 卡面图鉴`;
    const description =
      deal.description.replace(/\s+/g, " ").trim().slice(0, 180) ||
      "卡片活动详情";
    const pageUrl = new URL(`/deals/${deal.id}`, request.url).toString();
    const image = deal.iconUrl || "";

    html = html.replace(
      /<title>.*?<\/title>/i,
      `<title>${escapeHtml(title)}</title>`,
    );
    html = html.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeHtml(description)}" />`,
    );

    const meta = [
      `<meta property="og:type" content="article" />`,
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
      image
        ? `<meta property="og:image" content="${escapeHtml(image)}" />`
        : "",
      `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />`,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
      image
        ? `<meta name="twitter:image" content="${escapeHtml(image)}" />`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    html = html.replace("</head>", `${meta}\n</head>`);

    const headers = new Headers(assetResponse.headers);
    headers.set("content-type", "text/html; charset=utf-8");
    headers.set("cache-control", "public, max-age=60");
    headers.delete("content-encoding");
    headers.delete("content-length");
    headers.delete("etag");
    return new Response(request.method === "HEAD" ? null : html, {
      status: 200,
      headers,
    });
  } catch {
    return assetResponse;
  }
}

function sortDeals(deals: Deal[]) {
  return [...deals].sort(
    (a, b) => a.deadline.localeCompare(b.deadline) || a.id - b.id,
  );
}

async function handleDealsApi(
  request: Request,
  env: DealsEnv,
  id: string | undefined,
): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: apiHeaders() });
  }

  if (id === "session") {
    if (request.method === "GET") {
      return apiJson({ authenticated: await isDealsEditor(request, env) });
    }
    if (request.method === "POST") {
      if (!env.DEALS_PIN) return apiError(500, "编辑功能尚未配置。");
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return apiError(400, "请求格式不正确。");
      }
      const pin = asString((body as Record<string, unknown>)?.pin, 20);
      if (!/^\d{6}$/.test(pin) || pin !== env.DEALS_PIN)
        return apiError(401, "PIN 不正确。");
      const token = await sessionToken(env.DEALS_PIN);
      return apiJson({ authenticated: true }, 200, {
        "set-cookie": dealsCookie(request, token, DEALS_COOKIE_MAX_AGE),
      });
    }
    if (request.method === "DELETE") {
      return apiJson({ authenticated: false }, 200, {
        "set-cookie": dealsCookie(request, "", 0),
      });
    }
    return methodNotAllowed();
  }

  if (id && !/^\d+$/.test(id)) return apiError(404, "活动不存在。");
  const dealId = id ? Number(id) : 0;

  if (request.method === "GET") {
    const store = await readDealStore(env);
    if (id) {
      const deal = store.deals.find((item) => item.id === dealId);
      if (!deal) return apiError(404, "活动不存在。");
      return apiJson({ deal });
    }
    return apiJson({ deals: sortDeals(store.deals) });
  }

  if (
    request.method !== "POST" &&
    request.method !== "PUT" &&
    request.method !== "DELETE"
  )
    return methodNotAllowed();

  if (!sameOrigin(request)) return apiError(403, "请求来源不正确。");
  if (!(await isDealsEditor(request, env)))
    return apiError(401, "请先输入 PIN 解锁编辑。");

  if (request.method === "DELETE") {
    if (!id) return apiError(400, "缺少活动编号。");
    const store = await readDealStore(env);
    const nextDeals = store.deals.filter((item) => item.id !== dealId);
    if (nextDeals.length === store.deals.length)
      return apiError(404, "活动不存在。");
    await writeDealStore(env, { ...store, deals: nextDeals });
    return apiJson({ ok: true });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "请求格式不正确。");
  }
  const validated = validateDealInput(body);
  if (typeof validated === "string") return apiError(400, validated);

  const now = new Date().toISOString();
  const store = await readDealStore(env);

  if (request.method === "POST") {
    const deal: Deal = {
      ...validated,
      id: store.nextId,
      createdAt: now,
      updatedAt: now,
    };
    const nextStore = {
      nextId: store.nextId + 1,
      deals: [...store.deals, deal],
    };
    await writeDealStore(env, nextStore);
    return apiJson({ deal }, 201);
  }

  if (!id) return apiError(400, "缺少活动编号。");
  const index = store.deals.findIndex((item) => item.id === dealId);
  if (index < 0) return apiError(404, "活动不存在。");
  const deal: Deal = {
    ...store.deals[index],
    ...validated,
    id: dealId,
    updatedAt: now,
  };
  const deals = [...store.deals];
  deals[index] = deal;
  await writeDealStore(env, { ...store, deals });
  return apiJson({ deal });
}

const CIB_FOREX_PAGE =
  "https://personalbank.cib.com.cn/pers/main/pubinfo/ifxQuotationQuery.do";
const CIB_FOREX_LIST =
  "https://personalbank.cib.com.cn/pers/main/pubinfo/ifxQuotationQuery/list";
const WELAB_FX_JSON =
  "https://www.welab.bank/generated/fx/fx_rate.json";
const BOC_FOREX_PAGE = "https://www.boc.cn/sourcedb/whpj/";
const ABC_FOREX_API =
  "https://ewealth-abchina-com.translate.goog/app/data/api/DataService/ExchangeRateV2?_x_tr_sl=auto&_x_tr_tl=zh-CN&_x_tr_hl=zh-CN";
const ABC_FOREX_DIRECT =
  "https://ewealth.abchina.com/app/data/api/DataService/ExchangeRateV2";
const ABC_CROSS_API =
  "https://ewealth-abchina-com.translate.goog/app/data/api/DataService/RealTimeExchangeRateV2?_x_tr_sl=auto&_x_tr_tl=zh-CN&_x_tr_hl=zh-CN";
const ABC_CROSS_DIRECT =
  "https://ewealth.abchina.com/app/data/api/DataService/RealTimeExchangeRateV2";
const ICBC_FOREX_API = "https://papi.icbc.com.cn/exchanges/ns/getLatest";
const CCB_FOREX_XML = "https://wealth.ccb.com/cn/home/news/jshckpj_new2.xml";
const CCB_CROSS_XML = "https://wealth.ccb.com/cn/home/news/whckpj_new2.xml";
const BOCOM_FOREX_API =
  "https://www.bankcomm.com/SITE/queryExchangeResult.do";
const PSBC_FOREX_API =
  "https://s.psbc.com/portal/PsbcService/foreignexchange/curr?callback=cb";
const HUISHANG_FOREX_PAGE =
  "https://hxsh.hsbank.com.cn:20200/qy/page/forerate/forerate.jsp";
const HUAXING_FOREX_API =
  "https://www.ghbank.com.cn/product/findForeignExchangeList";
const SHENGJING_FOREX_PAGE =
  "https://www.shengjingbank.com.cn/exchangeRate.html";
const BOHAI_FOREX_PAGE =
  "https://www.cbhb.com.cn/cbhbank/apply/whpj/whpj.shtml";
const CZCB_FOREX_API =
  "https://www.czcb.com.cn/eportal/ui?moduleId=a01f56dab7da4b97ae2509c155c7e6b4&pageId=851f19b310a145ceaf4f82318aff6eb2&portal.url=/portlet/whpj!queryData.portlet";
const CZCB_CROSS_API =
  "https://www.czcb.com.cn/eportal/ui?moduleId=6ec635aefd8742e8a3180e1263e67c99&pageId=986df8a761c6415196bd41ab91ea47f8&portal.url=/portlet/whpj!queryDataWh.portlet";
const HANGZHOU_FOREX_PAGE =
  "https://www.hzbank.com.cn/hzyh/gjyw/bjfw24/whpj/index.html";
const SHANGHAI_FOREX_API =
  "https://www.bosc.cn/apiQry/apiQry/qryMcForexch";
const NANJING_FOREX_PAGE =
  "https://ebank.njcb.com.cn/perbank/PB00000016exchangeRateQry.do";
const BJRCB_FOREX_API =
  "https://www.bjrcb.com/fe/wtdf/json/foreignRate/queryForList";
const SHRCB_FOREX_BASE = "https://www.shrcb.com/exchangequotation";
const KYLC_FOREX_BASE = "https://www.kylc.com/bank/rmbfx";

const KYLC_FOREX_BANKS: Record<
  string,
  { code: string; label: string }
> = {
  cmb: { code: "cmb", label: "招商银行" },
  ceb: { code: "ceb", label: "中国光大银行" },
  hxb: { code: "hxb", label: "华夏银行" },
  spdb: { code: "spdb", label: "上海浦东发展银行" },
  citic: { code: "citic", label: "中信银行" },
  cmbc: { code: "cmbc", label: "中国民生银行" },
  czb: { code: "czb", label: "浙商银行" },
  hfbank: { code: "hfbank", label: "恒丰银行" },
  pab: { code: "pab", label: "平安银行" },
  cgb: { code: "cgb", label: "广发银行" },
  dongguancb: { code: "dongguancb", label: "东莞银行" },
  nbcb: { code: "nbcb", label: "宁波银行" },
  hsbc: { code: "hsbc", label: "汇丰银行（中国）" },
  gzcb: { code: "gzcb", label: "广州银行" },
  sdebank: { code: "sdebank", label: "顺德农村商业银行" },
  bob: { code: "bob", label: "北京银行" },
  bjrcb: { code: "bjrcb", label: "北京农村商业银行" },
};
const FOREX_CACHE_URL = "https://cards-viewer.internal/api/forex";
const FOREX_CACHE_SECONDS = 55;
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 8_000,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const BOC_CURRENCY_CODES: Record<string, string> = {
  美元: "USD",
  港币: "HKD",
  港元: "HKD",
  欧元: "EUR",
  日元: "JPY",
  英镑: "GBP",
  澳大利亚元: "AUD",
  澳元: "AUD",
  加拿大元: "CAD",
  新加坡元: "SGD",
  瑞士法郎: "CHF",
  新西兰元: "NZD",
  泰国铢: "THB",
  泰铢: "THB",
  韩国元: "KRW",
  澳门元: "MOP",
  新台币: "TWD",
  阿联酋迪拉姆: "AED",
  迪拉姆: "AED",
  墨西哥比索: "MXN",
  瑞典克朗: "SEK",
  挪威克朗: "NOK",
  丹麦克朗: "DKK",
  菲律宾比索: "PHP",
  卢布: "RUB",
  印度卢比: "INR",
  印尼卢比: "IDR",
  林吉特: "MYR",
  马来西亚林吉特: "MYR",
  越南盾: "VND",
  南非兰特: "ZAR",
  巴西雷亚尔: "BRL",
  土耳其里拉: "TRY",
  沙特里亚尔: "SAR",
  西非法郎: "XOF",
  肯尼亚先令: "KES",
  赞比亚克瓦查: "ZMW",
  波兰兹罗提: "PLN",
  捷克克朗: "CZK",
  匈牙利福林: "HUF",
  以色列谢克尔: "ILS",
  科威特第纳尔: "KWD",
  卡塔尔里亚尔: "QAR",
  阿曼里亚尔: "OMR",
  巴林第纳尔: "BHD",
};

const CURRENCY_NAMES: Record<string, string> = {
  USD: "美元",
  HKD: "港币",
  EUR: "欧元",
  JPY: "日元",
  GBP: "英镑",
  AUD: "澳大利亚元",
  CAD: "加拿大元",
  SGD: "新加坡元",
  CHF: "瑞士法郎",
  NZD: "新西兰元",
  THB: "泰国铢",
  KRW: "韩元",
  MOP: "澳门元",
  TWD: "新台币",
  AED: "阿联酋迪拉姆",
  MXN: "墨西哥比索",
  SEK: "瑞典克朗",
  NOK: "挪威克朗",
  DKK: "丹麦克朗",
  PHP: "菲律宾比索",
  RUB: "卢布",
  INR: "印度卢比",
  IDR: "印尼卢比",
  MYR: "林吉特",
  VND: "越南盾",
  ZAR: "南非兰特",
  BRL: "巴西雷亚尔",
  TRY: "土耳其里拉",
  SAR: "沙特里亚尔",
  PLN: "波兰兹罗提",
  CZK: "捷克克朗",
  HUF: "匈牙利福林",
  ILS: "以色列谢克尔",
  KWD: "科威特第纳尔",
  QAR: "卡塔尔里亚尔",
  MNT: "蒙古图格里克",
  KZT: "哈萨克斯坦坚戈",
  PKR: "巴基斯坦卢比",
};

const CCB_CURRENCY_CODES: Record<string, string> = {
  "840": "USD",
  "978": "EUR",
  "826": "GBP",
  "392": "JPY",
  "344": "HKD",
  "036": "AUD",
  "124": "CAD",
  "756": "CHF",
  "702": "SGD",
  "208": "DKK",
  "578": "NOK",
  "752": "SEK",
  "410": "KRW",
  "554": "NZD",
  "446": "MOP",
  "710": "ZAR",
  "764": "THB",
  "458": "MYR",
  "643": "RUB",
  "398": "KZT",
  "784": "AED",
  "682": "SAR",
  "348": "HUF",
  "484": "MXN",
  "985": "PLN",
  "949": "TRY",
  "203": "CZK",
  "376": "ILS",
  "496": "MNT",
  "586": "PKR",
  "360": "IDR",
};

type ForexRate = {
  name: string;
  code: string;
  unit: string;
  spotBuy: string;
  spotSell: string;
  cashBuy: string;
  cashSell: string;
};

type ForexBank = {
  source: string;
  updatedAt: string;
  rates: ForexRate[];
  pairs?: ForexPair[];
};

type ForexPair = {
  base: string;
  quote: string;
  buy: string;
  sell: string;
  updatedAt: string;
};

type BankKey =
  | "cib"
  | "boc"
  | "abc"
  | "icbc"
  | "ccb"
  | "bocom"
  | "psbc"
  | "hsbank"
  | "huaxing"
  | "cmb"
  | "cbhb"
  | "hfbank"
  | "hxb"
  | "spdb"
  | "ceb"
  | "shengjing"
  | "czb"
  | "cmbc"
  | "citic"
  | "czcb"
  | "dongguan"
  | "pab"
  | "cgb"
  | "ningbo"
  | "hangzhou"
  | "shanghai"
  | "nanjing"
  | "guangzhou"
  | "hsbc"
  | "welab"
  | "hsbc-hk"
  | "bochk"
  | "hsb"
  | "dbs-hk"
  | "shunde"
  | "beijing"
  | "bjrcb"
  | "shrcb";

type ForexPayload = {
  fetchedAt: string;
  banks: Record<BankKey, ForexBank | null>;
  errors: string[];
};


function responseCookies(headers: Headers): string[] {
  const withCookies = headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof withCookies.getSetCookie === "function") {
    return withCookies.getSetCookie();
  }
  const raw = headers.get("set-cookie");
  return raw ? raw.split(/,(?=[^;,\s]+=)/) : [];
}

function cookieHeader(cookies: string[]): string {
  return cookies
    .map((cookie) => cookie.split(";")[0]?.trim() || "")
    .filter(Boolean)
    .join("; ");
}

async function fetchCibForex(): Promise<ForexBank> {
  const pageResponse = await fetchWithTimeout(CIB_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      "user-agent": BROWSER_USER_AGENT,
    },
    redirect: "follow",
  });
  if (!pageResponse.ok) {
    throw new Error(`牌价页面请求失败（${pageResponse.status}）`);
  }

  const html = await pageResponse.text();
  const cookie = cookieHeader(responseCookies(pageResponse.headers));
  const params = new URLSearchParams({
    _search: "false",
    "dataSet.nd": String(Date.now()),
    "dataSet.rows": "80",
    "dataSet.page": "1",
    "dataSet.sidx": "",
    "dataSet.sord": "asc",
  });

  const listResponse = await fetchWithTimeout(`${CIB_FOREX_LIST}?${params}`, {
    headers: {
      accept: "application/json, text/javascript, */*; q=0.01",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: CIB_FOREX_PAGE,
      "user-agent": BROWSER_USER_AGENT,
      ...(cookie ? { cookie } : {}),
    },
  });
  if (!listResponse.ok) {
    throw new Error(`牌价数据请求失败（${listResponse.status}）`);
  }

  const payload = (await listResponse.json()) as {
    rows?: { cell?: unknown[] }[];
  };
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const rates = rows
    .map((row) => (Array.isArray(row.cell) ? row.cell : []))
    .filter((cell) => cell.length >= 7)
    .map((cell) => ({
      name: String(cell[0] ?? ""),
      code: String(cell[1] ?? ""),
      unit: "100.00",
      spotBuy: normalizeRate(cell[3], cell[2]),
      spotSell: normalizeRate(cell[4], cell[2]),
      cashBuy: normalizeRate(cell[5], cell[2]),
      cashSell: normalizeRate(cell[6], cell[2]),
    }));

  if (!rates.length) {
    throw new Error("兴业银行暂未返回牌价数据");
  }

  const updatedAt =
    html.match(/日期：\s*([^<]+)/)?.[1]?.trim() ||
    new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });

  return {
    source: "兴业银行人民币对外币牌价",
    updatedAt,
    rates,
  };
}

function htmlText(value: string) {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeRate(value: unknown, unit: unknown = 100) {
  const text = String(value ?? "").trim();
  if (!text || text === "-" || text === "--") return "";
  const numeric = Number.parseFloat(text.replace(/,/g, ""));
  const unitValue = Number.parseFloat(String(unit ?? 100));
  if (!Number.isFinite(numeric) || !Number.isFinite(unitValue) || unitValue <= 0)
    return "";
  return (numeric * 100 / unitValue)
    .toFixed(4)
    .replace(/\.?0+$/, "");
}

async function fetchBocForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(BOC_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://www.boc.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`中国银行牌价页面请求失败（${response.status}）`);
  }

  const html = await response.text();
  const rows = [
    ...html.matchAll(
      /<tr[^>]*data-currency=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/tr>/gi,
    ),
  ];
  let updatedAt = "";
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const cells = [
      ...row[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi),
    ].map((cell) => htmlText(cell[1]));
    if (cells.length < 8) continue;
    const name = cells[0];
    const code = BOC_CURRENCY_CODES[name];
    if (!code) continue;
    const published = cells[6].includes(":")
      ? cells[6]
      : `${cells[6]} ${cells[7]}`.trim();
    if (!updatedAt) updatedAt = published;
    rates.push({
      name,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(cells[1]),
      spotSell: normalizeRate(cells[3]),
      cashBuy: normalizeRate(cells[2]),
      cashSell: normalizeRate(cells[4]),
    });
  }

  if (!rates.length) {
    throw new Error("中国银行暂未返回牌价数据");
  }

  return {
    source: "中国银行外汇牌价",
    updatedAt,
    rates,
  };
}

async function fetchAbcForex(): Promise<ForexBank> {
  let lastError: unknown;
  for (const endpoint of [ABC_FOREX_API, ABC_FOREX_DIRECT]) {
    try {
      const bank = await fetchAbcForexFrom(endpoint);
      try {
        bank.pairs = await fetchAbcCrossPairs();
      } catch {
        bank.pairs = [];
      }
      return bank;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    lastError instanceof Error
      ? `农业银行牌价接口暂不可用：${lastError.message}`
      : "农业银行牌价接口暂不可用",
  );
}

async function fetchAbcCrossPairs(): Promise<ForexPair[]> {
  let lastError: unknown;
  for (const endpoint of [ABC_CROSS_API, ABC_CROSS_DIRECT]) {
    try {
      const response = await fetchWithTimeout(endpoint, {
        headers: {
          accept: "application/json",
          referer: "https://ewealth.abchina.com/ForeignExchange/CurrencyPairList/",
          "user-agent": BROWSER_USER_AGENT,
        },
      });
      if (!response.ok) throw new Error(String(response.status));
      const payload = (await response.json()) as {
        Data?: {
          Table?: {
            CurrencyPair?: string;
            BuyPrice?: string;
            SalePrice?: string;
            Date?: string;
            Time?: string;
          }[];
        };
      };
      const pairs: ForexPair[] = [];
      for (const row of payload.Data?.Table || []) {
        const match = String(row.CurrencyPair || "").match(
          /^([A-Z]{3})\/([A-Z]{3})/,
        );
        if (!match) continue;
        pairs.push({
          base: match[1],
          quote: match[2],
          buy: String(row.BuyPrice || ""),
          sell: String(row.SalePrice || ""),
          updatedAt: `${row.Date || ""} ${row.Time || ""}`.trim(),
        });
      }
      if (pairs.length) return pairs;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("农业银行外汇买卖牌价不可用");
}

async function fetchAbcForexFrom(endpoint: string): Promise<ForexBank> {
  const response = await fetchWithTimeout(endpoint, {
    headers: {
      accept: "application/json",
      referer: "https://ewealth.abchina.com/ForeignExchange/ListPrice/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`农业银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    Data?: {
      Table?: {
        CurrName?: string;
        BuyingPrice?: string;
        SellPrice?: string;
        CashBuyingPrice?: string;
        PublishTime?: string;
      }[];
    };
  };
  const table = Array.isArray(payload.Data?.Table) ? payload.Data.Table : [];
  const dated = table.map((row) => ({
    row,
    published: Date.parse(String(row.PublishTime || "")),
  }));
  const latest = dated.reduce(
    (value, item) =>
      Number.isFinite(item.published) && item.published > value
        ? item.published
        : value,
    0,
  );
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const { row, published } of dated) {
    const rawName = String(row.CurrName || "");
    const code = rawName.match(/\(([A-Z]{3})\)/)?.[1] || "";
    if (!code) continue;
    // ABC keeps old exotic-currency quotes in the same table with 2022
    // publish times; mixing them with today's quotes causes false alerts.
    if (
      latest > 0 &&
      (!Number.isFinite(published) || latest - published > 7 * 86_400_000)
    ) {
      continue;
    }
    if (!updatedAt) updatedAt = String(row.PublishTime || "");
    rates.push({
      name: rawName.replace(/\(.*\)/, "").trim() || CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.BuyingPrice),
      spotSell: normalizeRate(row.SellPrice),
      cashBuy: normalizeRate(row.CashBuyingPrice),
      cashSell: "",
    });
  }
  if (!rates.length) throw new Error("农业银行暂未返回牌价数据");
  return { source: "中国农业银行结售汇牌价", updatedAt, rates };
}

async function fetchIcbcForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(ICBC_FOREX_API, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      origin: "https://www.icbc.com.cn",
      referer: "https://www.icbc.com.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
    body: "{}",
  });
  if (!response.ok) throw new Error(`工商银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    data?: {
      currencyCHName?: string;
      currencyENName?: string;
      foreignBuy?: string;
      foreignSell?: string;
      cashBuy?: string;
      cashSell?: string;
      publishDate?: string;
      publishTime?: string;
    }[];
  };
  const rows = Array.isArray(payload.data) ? payload.data : [];
  let updatedAt = "";
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const code = String(row.currencyENName || "");
    if (!code) continue;
    if (!updatedAt) {
      updatedAt = `${row.publishDate || ""} ${row.publishTime || ""}`.trim();
    }
    rates.push({
      name: String(row.currencyCHName || CURRENCY_NAMES[code] || code),
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.foreignBuy),
      spotSell: normalizeRate(row.foreignSell),
      cashBuy: normalizeRate(row.cashBuy),
      cashSell: normalizeRate(row.cashSell),
    });
  }
  if (!rates.length) throw new Error("工商银行暂未返回牌价数据");
  return { source: "中国工商银行人民币即期外汇牌价", updatedAt, rates };
}

function xmlField(block: string, tag: string) {
  return block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`))?.[1]?.trim() || "";
}

async function fetchCcbForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(CCB_FOREX_XML, {
    headers: {
      accept: "application/xml,text/xml",
      referer: "https://wealth.ccb.com/chn/forex/exchange-quotations.shtml",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`建设银行牌价请求失败（${response.status}）`);
  const xml = await response.text();
  const blocks = [
    ...xml.matchAll(
      /<ReferencePriceSettlement[^>]*>([\s\S]*?)<\/ReferencePriceSettlement>/g,
    ),
  ];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const block of blocks) {
    const body = block[1];
    const ofrd = xmlField(body, "Ofrd_Ccy_CcyCd");
    const ofr = xmlField(body, "Ofr_Ccy_CcyCd");
    if (ofr !== "156" || ofrd === "156") continue;
    const code = CCB_CURRENCY_CODES[ofrd];
    if (!code) continue;
    if (!updatedAt) {
      const date = xmlField(body, "LstPr_Dt");
      const time = xmlField(body, "LstPr_Tm");
      updatedAt = `${date} ${time}`.trim();
    }
    rates.push({
      name: CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(xmlField(body, "BidRateOfCcy"), 1),
      spotSell: normalizeRate(xmlField(body, "OfrRateOfCcy"), 1),
      cashBuy: normalizeRate(xmlField(body, "BidRateOfCash"), 1),
      cashSell: normalizeRate(xmlField(body, "OfrRateOfCash"), 1),
    });
  }
  if (!rates.length) throw new Error("建设银行暂未返回牌价数据");
  const pairs: ForexPair[] = [];
  try {
    const crossResponse = await fetchWithTimeout(CCB_CROSS_XML, {
      headers: {
        accept: "application/xml,text/xml",
        referer: "https://wealth.ccb.com/chn/forex/exchange-quotations.shtml",
        "user-agent": BROWSER_USER_AGENT,
      },
    });
    if (crossResponse.ok) {
      const crossXml = await crossResponse.text();
      const crossBlocks = [
        ...crossXml.matchAll(
          /<ReferencePriceSettlement[^>]*>([\s\S]*?)<\/ReferencePriceSettlement>/g,
        ),
      ];
      for (const block of crossBlocks) {
        const body = block[1];
        const base = CCB_CURRENCY_CODES[xmlField(body, "Ofrd_Ccy_CcyCd")];
        const quote = CCB_CURRENCY_CODES[xmlField(body, "Ofr_Ccy_CcyCd")];
        if (!base || !quote) continue;
        pairs.push({
          base,
          quote,
          buy: xmlField(body, "BidRateOfCcy"),
          sell: xmlField(body, "OfrRateOfCcy"),
          updatedAt: `${xmlField(body, "LstPr_Dt")} ${xmlField(body, "LstPr_Tm")}`.trim(),
        });
      }
    }
  } catch {
    // Keep the CNY table usable if the cross-rate feed is unavailable.
  }
  return { source: "中国建设银行外汇牌价", updatedAt, rates, pairs };
}

async function fetchBocomForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(BOCOM_FOREX_API, {
    headers: {
      accept: "application/json,text/plain,*/*",
      referer:
        "https://www.bankcomm.com/BankCommSite/zonghang/cn/newWhpj/foreignExchangeSearch_Cn.html",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`交通银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    RSP_BODY?: { fileContent?: string };
  };
  const html = String(payload.RSP_BODY?.fileContent || "");
  const updatedAt =
    html.match(/更新时间：\s*([^<]+)/)?.[1]?.trim() || "";
  const rows = [
    ...html.matchAll(/<tr[^>]*class=["']data["'][^>]*>([\s\S]*?)<\/tr>/gi),
  ];
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 6) continue;
    const code = cells[0].match(/\(([A-Z]{3})\/CNY\)/)?.[1] || "";
    if (!code) continue;
    if (
      ![
        "USD",
        "HKD",
        "EUR",
        "GBP",
        "JPY",
        "AUD",
        "CAD",
        "KRW",
        "MOP",
        "SGD",
        "CHF",
        "NZD",
        "THB",
        "DKK",
        "NOK",
        "PHP",
        "SEK",
        "TWD",
        "MYR",
      ].includes(code)
    ) {
      continue;
    }
    const unit = cells[1];
    rates.push({
      name: cells[0].replace(/\(.*\)/, "").trim() || CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(cells[2], unit),
      spotSell: normalizeRate(cells[3], unit),
      cashBuy: normalizeRate(cells[4], unit),
      cashSell: normalizeRate(cells[5], unit),
    });
  }
  if (!rates.length) throw new Error("交通银行暂未返回牌价数据");
  return { source: "交通银行外汇牌价", updatedAt, rates };
}

async function fetchPsbcForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(PSBC_FOREX_API, {
    headers: {
      accept: "application/javascript,text/plain,*/*",
      referer: "https://www.psbc.com/cn/common/bjfw/whpjcx/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`邮储银行牌价请求失败（${response.status}）`);
  const text = await response.text();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("邮储银行返回格式异常");
  const payload = JSON.parse(text.slice(start, end + 1)) as {
    retCode?: string;
    resultList?: {
      cur?: string;
      fe_buy_prc?: string;
      fe_sell_prc?: string;
      fc_buy_prc?: string;
      fc_sell_prc?: string;
      effect_date?: string;
      effect_time?: string;
    }[];
  };
  if (payload.retCode && payload.retCode !== "000") {
    throw new Error("邮储银行暂未返回牌价数据");
  }
  const rows = Array.isArray(payload.resultList) ? payload.resultList : [];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const code = String(row.cur || "");
    if (!/^[A-Z]{3}$/.test(code)) continue;
    if (!updatedAt) {
      updatedAt = `${row.effect_date || ""} ${row.effect_time || ""}`.trim();
    }
    rates.push({
      name: CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.fe_buy_prc),
      spotSell: normalizeRate(row.fe_sell_prc),
      cashBuy: normalizeRate(row.fc_buy_prc),
      cashSell: normalizeRate(row.fc_sell_prc),
    });
  }
  if (!rates.length) throw new Error("邮储银行暂未返回牌价数据");
  return { source: "中国邮政储蓄银行外汇牌价", updatedAt, rates };
}

async function fetchHuishangForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(HUISHANG_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://hxsh.hsbank.com.cn:20200/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`徽商银行牌价请求失败（${response.status}）`);
  const html = await response.text();
  const updatedAt =
    html.match(
      /<span>\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\s*<\/span>/,
    )?.[1]?.trim() || "";
  const rows = [
    ...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi),
  ];
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 5) continue;
    const code = cells[0].match(/\(([A-Z]{3})\)/)?.[1] || "";
    if (!code) continue;
    const spotBuy = normalizeRate(cells[2]);
    const cashBuy = normalizeRate(cells[3]);
    const spotSell = normalizeRate(cells[4]);
    if (!spotBuy && !spotSell) continue;
    rates.push({
      name: CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy,
      spotSell,
      cashBuy,
      cashSell: spotSell,
    });
  }
  if (!rates.length) throw new Error("徽商银行暂未返回牌价数据");
  return { source: "徽商银行外汇牌价", updatedAt, rates };
}

async function fetchHuaxingForex(): Promise<ForexBank> {
  const body = new URLSearchParams({
    oldCcy: "",
    startTime: "",
    endTime: "",
    rateType: "CTR",
    beginNo: "0",
    upOrDown: "1",
    pageSize: "50",
  });
  const response = await fetchWithTimeout(HUAXING_FOREX_API, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      origin: "https://www.ghbank.com.cn",
      referer: "https://www.ghbank.com.cn/bank-product/",
      systemID: "NMB",
      srcSystemID: "NMB",
      "user-agent": BROWSER_USER_AGENT,
    },
    body,
  });
  if (!response.ok) throw new Error(`华兴银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    success?: string;
    list?: Record<string, unknown>[];
  };
  const rows = Array.isArray(payload.list) ? payload.list : [];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const code = String(row.crcycd || "");
    if (!/^[A-Z]{3}$/.test(code) || code === "CNY") continue;
    if (!updatedAt) {
      const date = String(row.efctdt || "");
      const time = String(row.efTime || "");
      if (/^\d{8}$/.test(date)) {
        updatedAt = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)} ${time}`;
      }
    }
    rates.push({
      name: CURRENCY_NAMES[code] || String(row.ccyname || code),
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.exbypr, 1),
      spotSell: normalizeRate(row.exslpr, 1),
      cashBuy: normalizeRate(row.csbypr, 1),
      cashSell: normalizeRate(row.csslpr, 1),
    });
  }
  if (!rates.length) throw new Error("华兴银行暂未返回牌价数据");
  return { source: "广东华兴银行外汇牌价", updatedAt, rates };
}

async function fetchCzcbForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(CZCB_FOREX_API, {
    method: "POST",
    headers: {
      accept: "application/json, text/javascript, */*; q=0.01",
      "accept-language": "zh-CN,zh;q=0.9",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      origin: "https://www.czcb.com.cn",
      referer: "https://www.czcb.com.cn/czcb/khfw/whpj/index.html",
      "x-requested-with": "XMLHttpRequest",
      "user-agent": BROWSER_USER_AGENT,
    },
    body: "pageNo=1&pageSize=50&curCodePair=",
  });
  if (!response.ok) throw new Error(`稠州银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    result?: Record<string, unknown>[];
  };
  const rows = Array.isArray(payload.result) ? payload.result : [];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const code = String(row.curCodePair || "").match(/\(([A-Z]{3})\)/)?.[1] || "";
    if (!code) continue;
    const unit = String(row.unit || "100");
    if (!updatedAt) {
      const created = String(row.ctreateDate || "");
      if (created) updatedAt = created;
    }
    rates.push({
      name: CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.exchBid, unit),
      spotSell: normalizeRate(row.exchOffer, unit),
      cashBuy: normalizeRate(row.cashBid, unit),
      cashSell: normalizeRate(row.cashOffer, unit),
    });
  }
  if (!rates.length) throw new Error("稠州银行暂未返回牌价数据");
  const crossResponse = await fetchWithTimeout(CZCB_CROSS_API, {
    method: "POST",
    headers: {
      accept: "application/json, text/javascript, */*; q=0.01",
      "accept-language": "zh-CN,zh;q=0.9",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      origin: "https://www.czcb.com.cn",
      referer: "https://www.czcb.com.cn/czcb/khfw/whmmckpj/index.html",
      "x-requested-with": "XMLHttpRequest",
      "user-agent": BROWSER_USER_AGENT,
    },
    body: "pageNo=1&pageSize=100&curCodePair=",
  });
  const pairs: ForexPair[] = [];
  if (crossResponse.ok) {
    const crossPayload = (await crossResponse.json()) as {
      result?: Record<string, unknown>[];
    };
    for (const row of crossPayload.result || []) {
      const pairName = String(row.curCodePair || "");
      const split = pairName.match(/^(.+?)兑(.+)$/);
      if (!split) continue;
      const base =
        BOC_CURRENCY_CODES[split[1].replace(/\s+/g, "")] || "";
      const quote =
        BOC_CURRENCY_CODES[split[2].replace(/\s+/g, "")] || "";
      if (!base || !quote) continue;
      pairs.push({
        base,
        quote,
        buy: String(row.exchBid || ""),
        sell: String(row.exchOffer || ""),
        updatedAt: String(row.ctreateDate || updatedAt),
      });
    }
  }
  return {
    source: "浙江稠州商业银行外汇牌价",
    updatedAt,
    rates,
    pairs,
  };
}

async function fetchBohaiForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(BOHAI_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://www.cbhb.com.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`渤海银行牌价请求失败（${response.status}）`);
  const html = await response.text();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 4) continue;
    const code = cells[0].match(/\(([A-Z]{3})\)/)?.[1] || "";
    if (!code) continue;
    const spotBuy = normalizeRate(cells[1]);
    const cashBuy = normalizeRate(cells[2]);
    const spotSell = normalizeRate(cells[3]);
    if (!spotBuy && !spotSell) continue;
    rates.push({
      name: CURRENCY_NAMES[code] || CURRENCY_NAMES[code] || code,
      code,
      unit: "100.00",
      spotBuy,
      spotSell,
      cashBuy,
      cashSell: spotSell,
    });
  }
  if (!rates.length) throw new Error("渤海银行暂未返回牌价数据");
  return { source: "渤海银行外汇牌价", updatedAt: "", rates };
}

async function fetchShengjingForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(SHENGJING_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://www.shengjingbank.com.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok)
    throw new Error(`盛京银行牌价请求失败（${response.status}）`);
  const html = await response.text();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 7) continue;
    const code = BOC_CURRENCY_CODES[cells[0].replace(/\s+/g, "")] || "";
    if (!code) continue;
    const spotBuy = normalizeRate(cells[1]);
    const cashBuy = normalizeRate(cells[2]);
    const spotSell = normalizeRate(cells[3]);
    if (!spotBuy && !spotSell) continue;
    const date = cells[5];
    const time = cells[6];
    if (!updatedAt && /^\d{8}$/.test(date)) {
      updatedAt = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)} ${time}`;
    }
    rates.push({
      name: CURRENCY_NAMES[code] || cells[0],
      code,
      unit: "100.00",
      spotBuy,
      spotSell,
      cashBuy,
      cashSell: spotSell,
    });
  }
  if (!rates.length) throw new Error("盛京银行暂未返回牌价数据");
  return { source: "盛京银行外汇牌价", updatedAt, rates };
}

async function fetchNanjingForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(NANJING_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://ebank.njcb.com.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`南京银行牌价请求失败（${response.status}）`);
  const html = await response.text();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rates: ForexRate[] = [];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 7) continue;
    const currencyName = cells[0].replace(/\s+/g, "");
    const code = BOC_CURRENCY_CODES[currencyName] || "";
    if (!code) continue;
    const unit = Number.parseFloat(cells[1] || "100");
    const spotBuy = normalizeRate(cells[4], unit);
    const spotSell = normalizeRate(cells[5], unit);
    if (!spotBuy && !spotSell) continue;
    rates.push({
      name: CURRENCY_NAMES[code] || currencyName,
      code,
      unit: "100.00",
      spotBuy,
      spotSell,
      cashBuy: normalizeRate(cells[2], unit),
      cashSell: normalizeRate(cells[3], unit),
    });
  }
  if (!rates.length) throw new Error("南京银行暂未返回牌价数据");
  return { source: "南京银行外汇牌价", updatedAt: "", rates };
}

async function fetchHangzhouForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(HANGZHOU_FOREX_PAGE, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "zh-CN,zh;q=0.9",
      referer: "https://www.hzbank.com.cn/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok)
    throw new Error(`杭州银行牌价请求失败（${response.status}）`);
  const html = await response.text();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (cell) => htmlText(cell[1]),
    );
    if (cells.length < 6) continue;
    const code = cells[0].match(/([A-Z]{3})\s*$/)?.[1] || "";
    if (!code) continue;
    const unit = Number.parseFloat(cells[1] || "100");
    const spotBuy = normalizeRate(cells[3], unit);
    const cashBuy = normalizeRate(cells[4], unit);
    const spotSell = normalizeRate(cells[5], unit);
    if (!spotBuy && !spotSell) continue;
    if (!updatedAt) updatedAt = cells[7];
    rates.push({
      name: CURRENCY_NAMES[code] || cells[0],
      code,
      unit: "100.00",
      spotBuy,
      spotSell,
      cashBuy,
      cashSell: spotSell,
    });
  }
  if (!rates.length) throw new Error("杭州银行暂未返回牌价数据");
  return { source: "杭州银行外汇牌价", updatedAt, rates };
}

async function fetchShanghaiForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(SHANGHAI_FOREX_API, {
    headers: {
      accept: "application/json",
      referer: "https://www.bosc.cn/m/home/lxkx/whpj/index.shtml",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok)
    throw new Error(`上海银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    data?: Record<string, unknown>[];
  };
  const rows = Array.isArray(payload.data) ? payload.data : [];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const code = String(row.currency1 || "");
    if (!/^[A-Z]{3}$/.test(code) || String(row.currency2 || "") !== "CNY")
      continue;
    const unit = Number.parseFloat(String(row.unit || 100));
    if (!updatedAt) updatedAt = String(row.createTime || "");
    rates.push({
      name: CURRENCY_NAMES[code] || String(row.currencyName || code),
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.buyPrice, unit),
      spotSell: normalizeRate(row.sellPrice, unit),
      cashBuy: normalizeRate(row.cashBuyPrice, unit),
      cashSell: normalizeRate(row.sellPrice, unit),
    });
  }
  if (!rates.length) throw new Error("上海银行暂未返回牌价数据");
  return { source: "上海银行外汇牌价", updatedAt, rates };
}

async function fetchBjrcbForex(): Promise<ForexBank> {
  const response = await fetchWithTimeout(BJRCB_FOREX_API, {
    headers: {
      accept: "application/json",
      referer: "https://www.bjrcb.com/pc/cn/index/whpj/list_1.shtml",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok)
    throw new Error(`北京农商银行牌价请求失败（${response.status}）`);
  const payload = (await response.json()) as {
    data?: { data?: Record<string, unknown>[] };
  };
  const codeMap: Record<string, string> = {
    "29": "AUD",
    "27": "JPY",
    "13": "HKD",
    "28": "CAD",
    "38": "EUR",
    "12": "GBP",
    "14": "USD",
  };
  const rows = payload.data?.data || [];
  const rates: ForexRate[] = [];
  let updatedAt = "";
  for (const row of rows) {
    const code = codeMap[String(row.Currency || "")];
    if (!code) continue;
    if (!updatedAt) updatedAt = String(row.Create_Date || "");
    rates.push({
      name: CURRENCY_NAMES[code] || String(row.Currency_Name || code),
      code,
      unit: "100.00",
      spotBuy: normalizeRate(row.Buying_Rate),
      spotSell: normalizeRate(row.Selling_Rate),
      cashBuy: normalizeRate(row.Cash_Buying_Rate),
      cashSell: "",
    });
  }
  if (!rates.length) throw new Error("北京农商银行暂未返回牌价数据");
  return { source: "北京农商银行外汇牌价", updatedAt, rates };
}

async function fetchShrcbForex(): Promise<ForexBank> {
  const candidates: string[] = [];
  const shanghaiNow = new Date(Date.now() + 8 * 3_600_000);
  for (const offset of [1, 0]) {
    const date = new Date(shanghaiNow.getTime() - offset * 86_400_000);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    candidates.push(`${SHRCB_FOREX_BASE}/${y}/${m}${d}.json`);
  }
  let lastError: unknown;
  for (const url of candidates) {
    try {
      const response = await fetchWithTimeout(url, {
        headers: {
          accept: "application/json",
          referer: "https://www.shrcb.com/shrcb/index/bjfw/whpj/whpjcx/index.html",
          "user-agent": BROWSER_USER_AGENT,
        },
      });
      if (!response.ok) throw new Error(String(response.status));
      const payload = (await response.json()) as {
        data?: Record<string, unknown>[];
      };
      const rows = Array.isArray(payload.data) ? payload.data : [];
      const dates = rows
        .map((row) => String(row.tradeDate || ""))
        .filter((value) => /^\d{8}$/.test(value));
      const latestDate = dates.sort().at(-1) || "";
      const rates: ForexRate[] = [];
      let updatedAt = "";
      for (const row of rows) {
        const code = String(row.currencyPair || "").match(/^([A-Z]{3})CNY$/)?.[1];
        if (!code) continue;
        if (
          ![
            "USD",
            "CAD",
            "GBP",
            "JPY",
            "EUR",
            "HKD",
            "SGD",
            "AUD",
            "AED",
            "NZD",
            "THB",
            "CHF",
          ].includes(code)
        ) {
          continue;
        }
        if (latestDate && String(row.tradeDate || "") !== latestDate) continue;
        const buy = normalizeRate(row.custBid ?? row.bid);
        const sell = normalizeRate(row.custOffer ?? row.offer);
        if (!buy && !sell) continue;
        if (!updatedAt) updatedAt = String(row.createTime || "");
        rates.push({
          name: CURRENCY_NAMES[code] || code,
          code,
          unit: "100.00",
          spotBuy: buy,
          spotSell: sell,
          cashBuy: buy,
          cashSell: sell,
        });
      }
      if (rates.length) {
        return { source: "上海农商银行外汇牌价", updatedAt, rates };
      }
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("上海农商银行暂未返回牌价数据");
}

type WelabPayload = {
  metadata?: {
    banks?: Record<string, { rateLastUpdatedAt?: number }>;
  };
  data?: Record<
    string,
    {
      wlbRate?: { rate?: string };
      rates?: { bankCode?: string; rate?: string }[];
    }
  >;
  createdAt?: number;
};

let welabPayloadCache: { at: number; payload: WelabPayload } | null = null;

async function fetchWelabPayload(): Promise<WelabPayload> {
  if (welabPayloadCache && Date.now() - welabPayloadCache.at < 55_000) {
    return welabPayloadCache.payload;
  }
  const response = await fetchWithTimeout(WELAB_FX_JSON, {
    headers: {
      accept: "application/json",
      referer: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
      "user-agent": BROWSER_USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`匯立銀行匯率请求失败（${response.status}）`);
  const payload = (await response.json()) as WelabPayload;
  welabPayloadCache = { at: Date.now(), payload };
  return payload;
}

function welabTimestamp(second: number | undefined) {
  if (!second) return "";
  const date = new Date(second * 1000 + 8 * 3_600_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")} ${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}:${String(date.getUTCSeconds()).padStart(2, "0")}`;
}

async function fetchWelabComparison(
  bankCode: string,
  label: string,
): Promise<ForexBank> {
  const payload = await fetchWelabPayload();
  const updatedAt = welabTimestamp(
    payload.metadata?.banks?.[bankCode]?.rateLastUpdatedAt ||
      payload.createdAt,
  );
  const format = (value: number) =>
    value.toFixed(4).replace(/\.?0+$/, "");
  const pairs: ForexPair[] = [];
  for (const [code, item] of Object.entries(payload.data || {})) {
    if (!/^[A-Z]{3}$/.test(code) || code === "HKD" || code === "CNY") {
      continue;
    }
    const rateText =
      bankCode === "WELAB_BANK"
        ? item.wlbRate?.rate
        : item.rates?.find((quote) => quote.bankCode === bankCode)?.rate;
    if (!rateText || !Number.isFinite(Number.parseFloat(rateText))) {
      continue;
    }
    pairs.push({
      base: code,
      quote: "HKD",
      // Only shown for HKD -> foreign, as a bank-sell quote.
      buy: "",
      sell: rateText,
      updatedAt,
    });
  }
  if (!pairs.length) {
    throw new Error(`${label}暂未返回汇率数据`);
  }
  return {
    source: `${label}汇率`,
    updatedAt,
    rates: [],
    pairs,
  };
}

function fetchWelabForex() {
  return fetchWelabComparison("WELAB_BANK", "匯立銀行");
}

function fetchHsbcHkForex() {
  return fetchWelabComparison("HSBC", "香港上海滙豐銀行");
}

function fetchBochkForex() {
  return fetchWelabComparison("BOCHK", "中國銀行(香港)");
}

function fetchHsbForex() {
  return fetchWelabComparison("HSB", "恒生銀行");
}

function fetchDbsHkForex() {
  return fetchWelabComparison("DBS", "星展銀行(香港)");
}

async function fetchKylcForex(key: string): Promise<ForexBank> {
  const meta = KYLC_FOREX_BANKS[key];
  if (!meta) throw new Error("未配置该银行牌价源");
  const response = await fetchWithTimeout(
    `${KYLC_FOREX_BASE}/b-${meta.code}.html`,
    {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "accept-language": "zh-CN,zh;q=0.9",
        referer: "https://www.kylc.com/",
        "user-agent": BROWSER_USER_AGENT,
      },
    },
  );
  if (!response.ok) throw new Error(`${meta.label}牌价请求失败（${response.status}）`);
  const html = await response.text();
  const rates: ForexRate[] = [];
  let updatedAt = "";
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const year = new Date().getFullYear();
  for (const row of rows) {
    if (!row[1].includes("bank-currency-cell")) continue;
    const name = row[1].match(
      /bank-currency-cell[^>]*>([\s\S]*?)<\/td>/i,
    )?.[1];
    if (!name) continue;
    const currencyName = htmlText(name);
    const code = BOC_CURRENCY_CODES[currencyName] || "";
    if (!code) continue;
    const values = [...row[1].matchAll(
      /bank-rate-value[^>]*>([\s\S]*?)<\/td>/gi,
    )].map((cell) => normalizeRate(htmlText(cell[1]), 1));
    if (values.length < 4) continue;
    const dateText = htmlText(
      row[1].match(/bank-date-cell[^>]*>([\s\S]*?)<\/td>/i)?.[1] || "",
    );
    if (!updatedAt && dateText) {
      const parsed = dateText.match(
        /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/,
      );
      if (parsed) {
        const dateYear = parsed[1] || String(year);
        const datePart = `${dateYear}-${parsed[2].padStart(2, "0")}-${parsed[3].padStart(2, "0")}`;
        updatedAt = parsed[4]
          ? `${datePart} ${parsed[4].padStart(2, "0")}:${parsed[5]}:00`
          : datePart;
      }
    }
    rates.push({
      name: CURRENCY_NAMES[code] || currencyName,
      code,
      unit: "100.00",
      spotBuy: values[0],
      cashBuy: values[1],
      spotSell: values[2],
      cashSell: values[3],
    });
  }
  if (!rates.length) throw new Error(`${meta.label}暂未返回牌价数据`);
  return { source: `${meta.label}外汇牌价`, updatedAt, rates };
}

async function handleForexApi(
  request: Request,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method !== "GET") return methodNotAllowed();

  const cache = caches.default;
  const cacheMinute = Math.floor(Date.now() / 60_000);
  const cacheKey = new Request(`${FOREX_CACHE_URL}?minute=${cacheMinute}`, {
    method: "GET",
  });
  const cached = await cache.match(cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("cache-control", "no-store");
    headers.set("x-forex-cache", "HIT");
    return new Response(cached.body, { status: cached.status, headers });
  }

  try {
    const fetchers: [BankKey, string, () => Promise<ForexBank>][] = [
      ["cib", "兴业银行", fetchCibForex],
      ["boc", "中国银行", fetchBocForex],
      ["abc", "农业银行", fetchAbcForex],
      ["icbc", "工商银行", fetchIcbcForex],
      ["ccb", "建设银行", fetchCcbForex],
      ["bocom", "交通银行", fetchBocomForex],
      ["psbc", "邮储银行", fetchPsbcForex],
      ["hsbank", "徽商银行", fetchHuishangForex],
      ["huaxing", "华兴银行", fetchHuaxingForex],
      ["cmb", "招商银行", () => fetchKylcForex("cmb")],
      ["hfbank", "恒丰银行", () => fetchKylcForex("hfbank")],
      ["hxb", "华夏银行", () => fetchKylcForex("hxb")],
      ["spdb", "上海浦东发展银行", () => fetchKylcForex("spdb")],
      ["ceb", "中国光大银行", () => fetchKylcForex("ceb")],
      ["shengjing", "盛京银行", fetchShengjingForex],
      ["cbhb", "渤海银行", fetchBohaiForex],
      ["czcb", "浙江稠州商业银行", fetchCzcbForex],
      ["czb", "浙商银行", () => fetchKylcForex("czb")],
      ["cmbc", "中国民生银行", () => fetchKylcForex("cmbc")],
      ["citic", "中信银行", () => fetchKylcForex("citic")],
      ["pab", "平安银行", () => fetchKylcForex("pab")],
      ["cgb", "广发银行", () => fetchKylcForex("cgb")],
      ["hangzhou", "杭州银行", fetchHangzhouForex],
      ["shanghai", "上海银行", fetchShanghaiForex],
      ["dongguan", "东莞银行", () => fetchKylcForex("dongguancb")],
      ["ningbo", "宁波银行", () => fetchKylcForex("nbcb")],
      ["hsbc", "汇丰银行（中国）", () => fetchKylcForex("hsbc")],
      ["welab", "匯立銀行", fetchWelabForex],
      ["hsbc-hk", "香港上海滙豐銀行", fetchHsbcHkForex],
      ["bochk", "中國銀行(香港)", fetchBochkForex],
      ["hsb", "恒生銀行", fetchHsbForex],
      ["dbs-hk", "星展銀行(香港)", fetchDbsHkForex],
      ["guangzhou", "广州银行", () => fetchKylcForex("gzcb")],
      ["shunde", "顺德农村商业银行", () => fetchKylcForex("sdebank")],
      ["beijing", "北京银行", () => fetchKylcForex("bob")],
      ["bjrcb", "北京农村商业银行", () => fetchKylcForex("bjrcb")],
      ["shrcb", "上海农村商业银行", fetchShrcbForex],
      ["nanjing", "南京银行", fetchNanjingForex],
    ];
    const results = await Promise.allSettled(
      fetchers.map(([, , fetcher]) => fetcher()),
    );
    const errors: string[] = [];
    const banks = {} as Record<BankKey, ForexBank | null>;
    fetchers.forEach(([key, label], index) => {
      const result = results[index];
      if (result.status === "fulfilled") {
        banks[key] = result.value;
        return;
      }
      banks[key] = null;
      errors.push(
        result.reason instanceof Error
          ? result.reason.message
          : `${label}牌价获取失败`,
      );
    });
    if (Object.values(banks).every((bank) => !bank)) {
      throw new Error(errors.join("；") || "外汇牌价获取失败，请稍后重试。");
    }
    const payload: ForexPayload = {
      fetchedAt: new Date().toISOString(),
      banks,
      errors,
    };
    const response = new Response(JSON.stringify(payload), {
      headers: {
        ...Object.fromEntries(corsHeaders()),
        "cache-control": "no-store",
        "content-type": "application/json; charset=utf-8",
        "x-forex-cache": "MISS",
      },
    });
    ctx.waitUntil(
      cache.put(
        cacheKey,
        new Response(JSON.stringify(payload), {
          headers: {
            "cache-control": `public, max-age=${FOREX_CACHE_SECONDS}`,
            "content-type": "application/json; charset=utf-8",
          },
        }),
      ),
    );
    return response;
  } catch (error) {
    return new Response(
      JSON.stringify({
        error:
          error instanceof Error ? error.message : "外汇牌价获取失败，请稍后重试。",
      }),
      {
        status: 502,
        headers: {
          ...Object.fromEntries(corsHeaders()),
          "cache-control": "no-store",
          "content-type": "application/json; charset=utf-8",
        },
      },
    );
  }
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/forex") {
      return handleForexApi(request, ctx);
    }
    const dealsMatch = url.pathname.match(/^\/api\/deals(?:\/([^/]+))?\/?$/);
    if (dealsMatch) {
      return handleDealsApi(request, env as DealsEnv, dealsMatch[1]);
    }
    const dealPageMatch = url.pathname.match(/^\/deals\/(\d+)\/?$/);
    if (
      dealPageMatch &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return serveDealPage(
        request,
        env as DealsEnv,
        Number(dealPageMatch[1]),
      );
    }
    const shortLinkMatch = url.pathname.match(/^\/s\/([^/]+)\/?$/);

    const logoMatch = url.pathname.match(
      /^\/export-logos\/([^/]+\.(?:png|svg|webp|ico|jpe?g|gif|avif))$/i,
    );
    if (logoMatch) {
      let filename: string;
      try {
        filename = decodeURIComponent(logoMatch[1]);
      } catch {
        return new Response("Invalid logo filename", { status: 400 });
      }
      if (/[\\/]/.test(filename)) {
        return new Response("Invalid logo filename", { status: 400 });
      }
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      if (request.method === "GET" || request.method === "HEAD") {
        return proxyResponse(
          request,
          `${CDN_ORIGIN}/issuers/logo/${encodeURIComponent(filename)}`,
          "public, max-age=3600",
        );
      }
      return methodNotAllowed();
    }

    const docsMatch = url.pathname.match(/^\/docs-data\/(.+)$/);
    if (docsMatch) {
      let pathname: string;
      try {
        pathname = decodeURIComponent(docsMatch[1]);
      } catch {
        return new Response("Invalid docs path", { status: 400 });
      }
      if (!pathname || pathname.includes("..") || pathname.startsWith("/")) {
        return new Response("Invalid docs path", { status: 400 });
      }
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      if (request.method === "GET" || request.method === "HEAD") {
        return proxyResponse(
          request,
          `${CDN_ORIGIN}/docs/${encodeURI(pathname)}`,
          "public, max-age=300",
        );
      }
      return methodNotAllowed();
    }

    const jsonSourceUrl = JSON_PROXY_URLS.get(url.pathname);
    if (jsonSourceUrl) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      if (request.method === "GET" || request.method === "HEAD") {
        return proxyResponse(request, jsonSourceUrl, "public, max-age=300");
      }
      return methodNotAllowed();
    }

    if (shortLinkMatch) {
      const key = shortLinkMatch[1];
      let target = "";
      try {
        target = (await loadShortLinks())[key] || "";
      } catch {
        target = "";
      }
      if (target) {
        try {
          const destination = new URL(target, request.url);
          if (
            destination.protocol === "http:" ||
            destination.protocol === "https:"
          ) {
            return Response.redirect(destination.toString(), 302);
          }
        } catch {
          // Fall through to the home page for malformed targets.
        }
      }
      return Response.redirect(new URL("/", request.url), 302);
    }

    // Static files and SPA routes are handled by the Static Assets binding.
    // API, proxy, and short-link paths are routed here by wrangler.jsonc.
    return env.ASSETS.fetch(request);
  },
};
