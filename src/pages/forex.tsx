import { ArrowLeft, ArrowRight, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeading, Shell } from "../components/Shell";
import { SmartImage } from "../components/SmartImage";
import { Spinner } from "../components/ui";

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
  pairs?: {
    base: string;
    quote: string;
    buy: string;
    sell: string;
    updatedAt: string;
  }[];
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

const CURRENCY_LABELS: Record<string, string> = {
  CNY: "人民币",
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
  THB: "泰铢",
  KRW: "韩元",
  TWD: "新台币",
  MOP: "澳门元",
  AED: "阿联酋迪拉姆",
  MXN: "墨西哥比索",
  SEK: "瑞典克朗",
  NOK: "挪威克朗",
  DKK: "丹麦克朗",
  PHP: "菲律宾比索",
  RUB: "俄罗斯卢布",
  INR: "印度卢比",
  IDR: "印尼卢比",
  MYR: "马来西亚林吉特",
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
  AOA: "安哥拉宽扎",
  BDT: "孟加拉塔卡",
  BWP: "博茨瓦纳普拉",
  EGP: "埃及镑",
  GHS: "加纳塞地",
  KES: "肯尼亚先令",
  KHR: "柬埔寨瑞尔",
  KZT: "哈萨克斯坦坚戈",
  NGN: "尼日利亚奈拉",
  PKR: "巴基斯坦卢比",
  TJS: "塔吉克斯坦索莫尼",
  TZS: "坦桑尼亚先令",
  XOF: "西非法郎",
  ZMW: "赞比亚克瓦查",
  MNT: "蒙古图格里克",
  OMR: "阿曼里亚尔",
  BHD: "巴林第纳尔",
  JOD: "约旦第纳尔",
};

function currencyLabel(code: string) {
  return code === "CNY" ? "人民币" : CURRENCY_LABELS[code] || code;
}

const BANKS: {
  key: BankKey;
  label: string;
  tag: "state" | "stock" | "city" | "rural" | "foreign";
  logoUrl: string;
  url: string;
}[] = [
  {
    key: "boc",
    label: "中国银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国银行.svg",
    url: "https://www.boc.cn/sourcedb/whpj/",
  },
  {
    key: "abc",
    label: "中国农业银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国农业银行.ico",
    url: "https://ewealth.abchina.com/ForeignExchange/ListPrice/",
  },
  {
    key: "icbc",
    label: "中国工商银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国工商银行.png",
    url: "https://www.icbc.com.cn/ICBC/%E9%87%91%E8%9E%8D%E4%BF%A1%E6%81%AF/%E8%A1%8C%E6%83%85%E6%95%B0%E6%8D%AE/%E4%BA%BA%E6%B0%91%E5%B8%81%E5%8D%B3%E6%9C%9F%E5%A4%96%E6%B1%87%E7%89%8C%E4%BB%B7/",
  },
  {
    key: "ccb",
    label: "中国建设银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国建设银行.svg",
    url: "https://wealth.ccb.com/chn/forex/exchange-quotations.shtml",
  },
  {
    key: "bocom",
    label: "交通银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/交通银行.svg",
    url: "https://www.bankcomm.com/BankCommSite/shtml/jyjr/cn/7158/7161/8091/list.shtml",
  },
  {
    key: "psbc",
    label: "中国邮政储蓄银行",
    tag: "state",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国邮政储蓄银行.svg",
    url: "https://www.psbc.com/cn/common/bjfw/whpjcx/",
  },
  {
    key: "cib",
    label: "兴业银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/兴业银行.svg",
    url: "https://www.cib.com.cn/cn/homepage/FinServ/Info/foreign.html",
  },
  {
    key: "cmb",
    label: "招商银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/招商银行.svg",
    url: "https://fx.cmbchina.com/hq/",
  },
  {
    key: "hfbank",
    label: "恒丰银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/恒丰银行.svg",
    url: "https://www.hfbank.com.cn/bjfw/hqzx/whpj/index.shtml",
  },
  {
    key: "hxb",
    label: "华夏银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/华夏银行.svg",
    url: "https://psbank.hxb.com.cn/gateway/forexquote.jsp",
  },
  {
    key: "spdb",
    label: "上海浦东发展银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/上海浦东发展银行.svg",
    url: "https://www.spdb.com.cn/wh_pj/index.shtml",
  },
  {
    key: "ceb",
    label: "中国光大银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国光大银行.jpg",
    url: "https://www.cebbank.com/site/ygzx/whpj/index.html?page=1",
  },
  {
    key: "czb",
    label: "浙商银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/浙商银行.ico",
    url: "https://perbank.czbank.com/PERBANK/Trans",
  },
  {
    key: "cmbc",
    label: "中国民生银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国民生银行.ico",
    url: "https://www.kylc.com/bank/rmbfx/b-cmbc.html",
  },
  {
    key: "citic",
    label: "中信银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中信银行.png",
    url: "https://www.kylc.com/bank/rmbfx/b-citic.html",
  },
  {
    key: "pab",
    label: "平安银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/平安银行.svg",
    url: "https://bank.pingan.com.cn/m/bces-foex/outwardremit/exchange/price/index.html",
  },
  {
    key: "cgb",
    label: "广发银行",
    tag: "stock",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/广发银行.svg",
    url: "https://www.cgbchina.com.cn/gws-web/main/index/index.html?pageCode=PC200003002&checkFactor=640f3c489f67f0a847d17cb2efaee6",
  },
  {
    key: "cbhb",
    label: "渤海银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/渤海银行.svg",
    url: "https://www.cbhb.com.cn/cbhbank/apply/whpj/whpj.shtml",
  },
  {
    key: "shengjing",
    label: "盛京银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/盛京银行.svg",
    url: "https://www.shengjingbank.com.cn/exchangeRate.html",
  },
  {
    key: "czcb",
    label: "浙江稠州商业银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/浙江稠州商业银行.svg",
    url: "https://www.czcb.com.cn/czcb/khfw/whpj/index.html",
  },
  {
    key: "dongguan",
    label: "东莞银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/东莞银行.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-dongguancb.html",
  },
  {
    key: "ningbo",
    label: "宁波银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/宁波银行.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-nbcb.html",
  },
  {
    key: "hangzhou",
    label: "杭州银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/杭州银行.svg",
    url: "https://www.hzbank.com.cn/hzyh/gjyw/bjfw24/whpj/index.html",
  },
  {
    key: "shanghai",
    label: "上海银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/上海银行.png",
    url: "https://www.bosc.cn/m/home/lxkx/whpj/index.shtml",
  },
  {
    key: "nanjing",
    label: "南京银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/南京银行.svg",
    url: "https://ebank.njcb.com.cn/perbank/PB00000016exchangeRateQry.do",
  },
  {
    key: "guangzhou",
    label: "广州银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/广州银行.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-gzcb.html",
  },
  {
    key: "hsbc",
    label: "汇丰银行（中国）",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/HSBC.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-hsbc.html",
  },
  {
    key: "welab",
    label: "匯立銀行",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/匯立銀行.png",
    url: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
  },
  {
    key: "hsbc-hk",
    label: "香港上海滙豐銀行",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/HSBC.svg",
    url: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
  },
  {
    key: "bochk",
    label: "中國銀行(香港)",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/中国银行.svg",
    url: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
  },
  {
    key: "hsb",
    label: "恒生銀行",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/恒生銀行.svg",
    url: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
  },
  {
    key: "dbs-hk",
    label: "星展銀行(香港)",
    tag: "foreign",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/DBS.svg",
    url: "https://www.welab.bank/zh-CN/feature/fx-daily-leaderboard/",
  },
  {
    key: "shunde",
    label: "顺德农村商业银行",
    tag: "rural",
    logoUrl:
      "https://cards-cdn.gtbro.vip/issuers/logo/广东顺德农村商业银行.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-sdebank.html",
  },
  {
    key: "beijing",
    label: "北京银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/北京银行.svg",
    url: "https://www.bankofbeijing.com.cn/personal/personalExchangeRate",
  },
  {
    key: "bjrcb",
    label: "北京农村商业银行",
    tag: "rural",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/北京农村商业银行.svg",
    url: "https://www.kylc.com/bank/rmbfx/b-bjrcb.html",
  },
  {
    key: "shrcb",
    label: "上海农村商业银行",
    tag: "rural",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/上海农村商业银行.png",
    url: "https://www.shrcb.com/shrcb/index/bjfw/whpj/whpjcx/index.html",
  },
  {
    key: "hsbank",
    label: "徽商银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/徽商银行.svg",
    url: "https://hxsh.hsbank.com.cn:20200/qy/page/forerate/forerate.jsp",
  },
  {
    key: "huaxing",
    label: "广东华兴银行",
    tag: "city",
    logoUrl: "https://cards-cdn.gtbro.vip/issuers/logo/广东华兴银行.svg",
    url: "https://www.ghbank.com.cn/bank-product/#/customerService/exchangeRate",
  },
];

const BANK_TAG_ORDER: Record<(typeof BANKS)[number]["tag"], number> = {
  state: 0,
  stock: 1,
  city: 2,
  rural: 3,
  foreign: 4,
};

const ORDERED_BANKS = [...BANKS].sort((a, b) => {
  if (a.key === "cib") return -1;
  if (b.key === "cib") return 1;
  return BANK_TAG_ORDER[a.tag] - BANK_TAG_ORDER[b.tag];
});

const HK_COMPARISON_KEYS = new Set<BankKey>([
  "welab",
  "hsbc-hk",
  "bochk",
  "hsb",
  "dbs-hk",
]);

const CURRENCY_PRIORITY = [
  "USD",
  "EUR",
  "HKD",
  "JPY",
  "GBP",
  "AUD",
  "CAD",
  "SGD",
  "CHF",
  "NZD",
  "THB",
  "KRW",
  "TWD",
  "MOP",
  "AED",
  "MXN",
  "SEK",
];

const RATE_COLUMNS: {
  key: "spotBuy" | "spotSell" | "cashBuy" | "cashSell";
  label: string;
  higherIsBetter: boolean;
}[] = [
  { key: "spotBuy", label: "现汇买入", higherIsBetter: true },
  { key: "spotSell", label: "现汇卖出", higherIsBetter: false },
  { key: "cashBuy", label: "现钞买入", higherIsBetter: true },
  { key: "cashSell", label: "现钞卖出", higherIsBetter: false },
];

const TABLE_COLUMNS: {
  key: "spotBuy" | "spotSell";
  label: string;
  higherIsBetter: boolean;
}[] = [
  { key: "spotBuy", label: "银行买入(结汇)", higherIsBetter: true },
  { key: "spotSell", label: "银行卖出(购汇)", higherIsBetter: false },
];

function codeFromPath(path: string) {
  return path.match(/^\/forex\/([a-z]{3})$/i)?.[1]?.toUpperCase() || "";
}

function readForexPair(path: string) {
  const params = new URLSearchParams(window.location.search);
  const fallback = codeFromPath(path);
  let left = params.get("from") || "CNY";
  let right = params.get("to") || fallback || "HKD";
  if (left === right) {
    left = "CNY";
    right = right === "CNY" ? "HKD" : right;
  }
  return { left, right };
}

function writeForexPair(left: string, right: string, replace = false) {
  const url = `/forex?from=${encodeURIComponent(left)}&to=${encodeURIComponent(right)}`;
  history[replace ? "replaceState" : "pushState"](null, "", url);
}

function rateNumber(value: string) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatRate(value: string) {
  return value && value !== "-" ? value : "—";
}

function formatFetchedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function pad2(value: string) {
  return value.padStart(2, "0");
}

function formatBankTime(value: string) {
  const text = String(value || "").trim();
  if (!text) return "";
  let match = text.match(
    /^(\d{4})年(\d{1,2})月(\d{1,2})日.*?(\d{1,2}):(\d{2}):(\d{2})/,
  );
  if (match) {
    return `${match[1]}-${pad2(match[2])}-${pad2(match[3])} ${pad2(match[4])}:${pad2(match[5])}:${pad2(match[6])}`;
  }
  match = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{2}):(\d{2})/,
  );
  if (match) {
    return `${match[1]}-${pad2(match[2])}-${pad2(match[3])} ${pad2(match[4])}:${pad2(match[5])}:${pad2(match[6])}`;
  }
  match = text.match(/^(\d{4})(\d{2})(\d{2})\s*(\d{2})(\d{2})(\d{2})/);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}`;
  }
  return text;
}

function timeOnly(value: string) {
  return formatBankTime(value).split(" ")[1] || "";
}

function formatUpdateDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function timeValue(value: string) {
  const normalized = formatBankTime(value).replace(" ", "T");
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function quoteDateKey(value: string | undefined) {
  if (!value) return "";
  const match =
    value.match(/(\d{4})-(\d{2})-(\d{2})/) ||
    value.match(/(\d{4})(\d{2})(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function isStaleQuote(value: string | undefined, now = new Date()) {
  if (now.getHours() < 7) return false;
  const date = quoteDateKey(value);
  if (!date) return false;
  return date < localDateKey(now);
}

function isPriceQuoteBelow(value: string | undefined, now = new Date()) {
  const date = quoteDateKey(value);
  if (!date) return false;
  if (now.getHours() < 7) {
    const yesterday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
    );
    return date < localDateKey(yesterday);
  }
  return date < localDateKey(now);
}

function bestValue(
  rates: (ForexRate | undefined)[],
  key: (typeof RATE_COLUMNS)[number]["key"],
  higherIsBetter: boolean,
) {
  const values = rates
    .map((rate) => (rate ? rateNumber(rate[key]) : null))
    .filter((value): value is number => value !== null);
  if (values.length < 2) return null;
  return higherIsBetter ? Math.max(...values) : Math.min(...values);
}

function discountedCibRate(rate: ForexRate): ForexRate | null {
  const buy = rateNumber(rate.spotBuy);
  const sell = rateNumber(rate.spotSell);
  if (buy === null || sell === null) return null;
  // CIB's promo prices are the 50% spread around the spot mid.
  // Both buy and sell use the spot quotes; cash quotes are irrelevant here.
  const mid = (buy + sell) / 2;
  const promoBuy = mid - (mid - buy) / 2;
  const promoAsk = mid + (sell - mid) / 2;
  const format = (value: number) =>
    value.toFixed(4).replace(/\.?0+$/, "");
  return {
    ...rate,
    spotBuy: format(promoBuy),
    spotSell: format(promoAsk),
    cashBuy: rate.cashBuy,
    cashSell: rate.cashSell,
  };
}

function formatAmount(value: number, digits = 2) {
  return value.toLocaleString("zh-CN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function ForexPage({ path = "/forex" }: { path?: string }) {
  const [data, setData] = useState<ForexPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [countdown, setCountdown] = useState(60);
  const [calcDirection, setCalcDirection] = useState<"ltr" | "rtl">("ltr");
  const initialPair = readForexPair(path);
  const [leftCurrency, setLeftCurrency] = useState(initialPair.left);
  const [rightCurrency, setRightCurrency] = useState(initialPair.right);
  const [leftAmount, setLeftAmount] = useState("1000");
  const [rightAmount, setRightAmount] = useState("");
  const [viewMode, setViewMode] = useState<"banks" | "price" | "best" | "bugs">("banks");
  const [changedCells, setChangedCells] = useState<Set<string>>(new Set());
  const [pulse, setPulse] = useState(0);
  const previousRatesRef = useRef<Map<string, string>>(new Map());
  const busyRef = useRef(false);

  useEffect(() => {
    const pair = readForexPair(path);
    writeForexPair(pair.left, pair.right, true);
    // Normalize old /forex/HKD links into the two-currency query form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const syncPair = () => {
      if (location.pathname !== "/forex") return;
      const pair = readForexPair(location.pathname);
      setLeftCurrency(pair.left);
      setRightCurrency(pair.right);
    };
    window.addEventListener("popstate", syncPair);
    return () => window.removeEventListener("popstate", syncPair);
  }, []);

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const response = await fetch("/api/forex", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const text = await response.text();
      let payload: ForexPayload | { error?: string };
      try {
        payload = JSON.parse(text) as ForexPayload | { error?: string };
      } catch {
        throw new Error("牌价接口暂时不可用，请稍后重试。");
      }
      if (!response.ok || !("banks" in payload)) {
        throw new Error(
          "error" in payload && payload.error
            ? payload.error
            : "牌价暂时无法获取",
        );
      }
      setData(payload);
      setError("");
      setCountdown(60);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "牌价获取失败，请稍后重试。",
      );
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshTimer = window.setInterval(() => {
      void load();
    }, 60_000);
    const tickTimer = window.setInterval(() => {
      setCountdown((value) => (value > 0 ? value - 1 : 0));
    }, 1_000);
    return () => {
      window.clearInterval(refreshTimer);
      window.clearInterval(tickTimer);
    };
  }, [load]);

  const options = useMemo(() => {
    const codes = new Set<string>();
    for (const bank of Object.values(data?.banks || {})) {
      bank?.rates.forEach((rate) => codes.add(rate.code));
    }
    const priority = new Map(
      CURRENCY_PRIORITY.map((code, index) => [code, index]),
    );
    return [...codes].sort((a, b) => {
      const aPriority = priority.get(a) ?? 999;
      const bPriority = priority.get(b) ?? 999;
      return aPriority - bPriority || a.localeCompare(b);
    });
  }, [data]);

  const urlCode = codeFromPath(path);
  const selected =
    urlCode && options.includes(urlCode)
      ? urlCode
      : options.includes("HKD")
        ? "HKD"
        : options.includes("USD")
          ? "USD"
          : options[0] || "";

  const banks = data?.banks;
  const isCrossPair = leftCurrency !== "CNY" && rightCurrency !== "CNY";
  const showHkComparison =
    leftCurrency === "HKD" && rightCurrency === "USD";
  const visibleBanks = ORDERED_BANKS.filter(
    (bank) => !HK_COMPARISON_KEYS.has(bank.key) || showHkComparison,
  );
  const tableSelected = isCrossPair
    ? ""
    : rightCurrency !== "CNY"
      ? rightCurrency
      : leftCurrency !== "CNY"
        ? leftCurrency
        : selected;
  const selectedRates = visibleBanks.map((bank) => {
    const bankData = banks?.[bank.key];
    if (isCrossPair) {
      const pairs = bankData?.pairs || [];
      const direct = pairs.find(
        (pair) => pair.base === leftCurrency && pair.quote === rightCurrency,
      );
      const reverse = pairs.find(
        (pair) => pair.base === rightCurrency && pair.quote === leftCurrency,
      );
      const directBuy = direct ? rateNumber(direct.buy) : null;
      const directSell = direct ? rateNumber(direct.sell) : null;
      const reverseBuy = reverse ? rateNumber(reverse.buy) : null;
      const reverseSell = reverse ? rateNumber(reverse.sell) : null;
      // The table quotes the FROM currency per one TO currency.
      // If the pair is stored in the opposite direction, invert it.
      const crossBuy = reverse
        ? reverseBuy
        : directSell !== null && directSell !== 0
          ? 1 / directSell
          : null;
      const crossSell = reverse
        ? reverseSell
        : directBuy !== null && directBuy !== 0
          ? 1 / directBuy
          : null;
      if (crossBuy === null && crossSell === null) return undefined;
      const formatCross = (value: number) =>
        value.toFixed(6).replace(/\.?0+$/, "");
      return {
        name: `${currencyName(leftCurrency)}/${currencyName(rightCurrency)}`,
        code: rightCurrency,
        unit: "1",
        spotBuy: crossBuy !== null ? formatCross(crossBuy) : "",
        spotSell: crossSell !== null ? formatCross(crossSell) : "",
        cashBuy: crossBuy !== null ? formatCross(crossBuy) : "",
        cashSell: crossSell !== null ? formatCross(crossSell) : "",
      } satisfies ForexRate;
    }
    return bankData?.rates.find((rate) => rate.code === tableSelected);
  });
  const selectedName = isCrossPair
    ? `${currencyName(leftCurrency)}/${currencyName(rightCurrency)}`
    : selectedRates.find(Boolean)?.name || tableSelected || "外汇";
  const selectedCode = isCrossPair
    ? `${leftCurrency}/${rightCurrency}`
    : tableSelected || "—";
  const cibRate = isCrossPair
    ? undefined
    : banks?.cib?.rates.find((rate) => rate.code === tableSelected);
  const promoRate = cibRate ? discountedCibRate(cibRate) : null;
  const displayRates = selectedRates.map((rate, index) =>
    !isCrossPair && visibleBanks[index].key === "cib" && promoRate
      ? { ...promoRate }
      : rate,
  );
  const bankRows = visibleBanks.map((bank, index) => ({
    bank,
    bankData: banks?.[bank.key],
    rate: displayRates[index],
    originalRate: isCrossPair ? undefined : selectedRates[index],
    isPromo: !isCrossPair && bank.key === "cib" && Boolean(promoRate),
  })).sort((a, b) => {
    if (a.rate && !b.rate) return -1;
    if (!a.rate && b.rate) return 1;
    return 0;
  });
  const now = new Date();
  const priceColumns = TABLE_COLUMNS.map((column) =>
    bankRows
      .map((row) => ({
        row,
        value: row.rate ? rateNumber(row.rate[column.key]) : null,
      }))
      .filter(
        (item): item is { row: (typeof bankRows)[number]; value: number } =>
          item.value !== null,
      )
      .sort((a, b) => {
        const staleA = isPriceQuoteBelow(a.row.bankData?.updatedAt, now);
        const staleB = isPriceQuoteBelow(b.row.bankData?.updatedAt, now);
        if (staleA !== staleB) return staleA ? 1 : -1;
        const priceDiff = column.higherIsBetter
          ? b.value - a.value
          : a.value - b.value;
        if (priceDiff !== 0) return priceDiff;
        return (
          timeValue(b.row.bankData?.updatedAt || "") -
          timeValue(a.row.bankData?.updatedAt || "")
        );
      }),
  );
  const priceRowCount = Math.max(
    0,
    ...priceColumns.map((items) => items.length),
  );

  const bugAlerts = useMemo(() => {
    const quotesByPair = new Map<
      string,
      { bank: string; buy: number; sell: number }[]
    >();
    const addQuote = (
      base: string,
      quote: string,
      bank: string,
      buy: number | null,
      sell: number | null,
      updatedAt: string | undefined,
    ) => {
      if (buy === null || sell === null) return;
      if (isStaleQuote(updatedAt, now)) return;
      const key = `${base}/${quote}`;
      const quotes = quotesByPair.get(key) || [];
      quotes.push({ bank, buy, sell });
      quotesByPair.set(key, quotes);
    };
    for (const bank of ORDERED_BANKS) {
      const bankData = banks?.[bank.key];
      if (!bankData) continue;
      for (const rawRate of bankData.rates) {
        const rate = bank.key === "cib" ? discountedCibRate(rawRate) : rawRate;
        if (!rate) continue;
        addQuote(
          rate.code,
          "CNY",
          bank.label,
          rateNumber(rate.spotBuy),
          rateNumber(rate.spotSell),
          bankData.updatedAt,
        );
      }
      for (const pair of bankData.pairs || []) {
        addQuote(
          pair.base,
          pair.quote,
          bank.label,
          rateNumber(pair.buy),
          rateNumber(pair.sell),
          pair.updatedAt || bankData.updatedAt,
        );
      }
    }
    const alerts: {
      pair: string;
      middle: string;
      buyBank: string;
      buyPrice: number;
      sellBank: string;
      sellPrice: number;
      spread: number;
      ratio: number;
    }[] = [];
    const seen = new Set<string>();
    const addAlert = (
      pair: string,
      middle: string,
      buyBank: string,
      buyPrice: number,
      sellBank: string,
      sellPrice: number,
    ) => {
      const spread = buyPrice - sellPrice;
      const ratio = spread / sellPrice;
      if (spread <= 0 || ratio < 0.01) return;
      const key = `${pair}:${buyBank}:${buyPrice}:${sellBank}:${sellPrice}`;
      if (seen.has(key)) return;
      seen.add(key);
      alerts.push({
        pair,
        middle,
        buyBank,
        buyPrice,
        sellBank,
        sellPrice,
        spread,
        ratio,
      });
    };
    quotesByPair.forEach((quotes, pair) => {
      const [base, middle] = pair.split("/");
      let bestBuy: { bank: string; value: number } | null = null;
      let bestSell: { bank: string; value: number } | null = null;
      for (const quote of quotes) {
        if (!bestBuy || quote.buy > bestBuy.value) {
          bestBuy = { bank: quote.bank, value: quote.buy };
        }
        if (!bestSell || quote.sell < bestSell.value) {
          bestSell = { bank: quote.bank, value: quote.sell };
        }
      }
      if (bestBuy && bestSell) {
        addAlert(
          pair,
          middle,
          bestBuy.bank,
          bestBuy.value,
          bestSell.bank,
          bestSell.value,
        );
      }
      // Same-bank internal mispricing is allowed too.
      for (const quote of quotes) {
        addAlert(pair, middle, quote.bank, quote.buy, quote.bank, quote.sell);
      }
    });
    return alerts.sort((a, b) => b.ratio - a.ratio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    previousRatesRef.current = new Map();
    setChangedCells(new Set());
  }, [selected]);

  useEffect(() => {
    if (!data) return;
    const next = new Map<string, string>();
    for (const row of bankRows) {
      for (const column of RATE_COLUMNS) {
        next.set(`${row.bank.key}:${column.key}`, row.rate?.[column.key] || "");
      }
    }
    const previous = previousRatesRef.current;
    const changed = new Set<string>();
    if (previous.size) {
      next.forEach((value, key) => {
        const oldValue = previous.get(key);
        if (oldValue !== undefined && oldValue !== value) changed.add(key);
      });
    }
    previousRatesRef.current = next;
    setChangedCells(changed);
    if (changed.size) setPulse((value) => value + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const currencyChoices = ["CNY", ...options.filter((code) => code !== "CNY")];
  const getBankRate = (bankKey: BankKey, code: string) => {
    const raw = banks?.[bankKey]?.rates.find((rate) => rate.code === code);
    if (!raw) return null;
    return bankKey === "cib" ? discountedCibRate(raw) : raw;
  };
  const pairQuotes = ORDERED_BANKS.flatMap((bank) => {
    if (leftCurrency !== "CNY" && rightCurrency !== "CNY") {
      const pairs = banks?.[bank.key]?.pairs || [];
      const direct = pairs.find(
        (pair) => pair.base === leftCurrency && pair.quote === rightCurrency,
      );
      const reverse = pairs.find(
        (pair) => pair.base === rightCurrency && pair.quote === leftCurrency,
      );
      if (!direct && !reverse) return [];
      const directBuy = direct ? rateNumber(direct.buy) : null;
      const directSell = direct ? rateNumber(direct.sell) : null;
      const reverseBuy = reverse ? rateNumber(reverse.buy) : null;
      const reverseSell = reverse ? rateNumber(reverse.sell) : null;
      const rightPerLeft =
        directBuy !== null
          ? directBuy
          : reverseSell !== null && reverseSell !== 0
            ? 1 / reverseSell
            : null;
      const leftPerRight =
        reverseBuy !== null
          ? reverseBuy
          : directSell !== null && directSell !== 0
            ? 1 / directSell
            : null;
      if (rightPerLeft === null || leftPerRight === null) return [];
      const rateValue = calcDirection === "ltr" ? rightPerLeft : leftPerRight;
      return [
        {
          bank: bank.label,
          rightPerLeft,
          leftPerRight,
          rateText:
            calcDirection === "ltr"
              ? `${rateValue.toFixed(4)} ${rightCurrency}`
              : `${rateValue.toFixed(4)} ${leftCurrency}`,
          label: "外汇买卖",
        },
      ];
    }
    const leftRate = getBankRate(bank.key, leftCurrency);
    const rightRate = getBankRate(bank.key, rightCurrency);
    const leftBuy =
      leftCurrency === "CNY"
        ? 100
        : leftRate
          ? rateNumber(leftRate.spotBuy)
          : null;
    const leftSell =
      leftCurrency === "CNY"
        ? 100
        : leftRate
          ? rateNumber(leftRate.spotSell)
          : null;
    const rightBuy =
      rightCurrency === "CNY"
        ? 100
        : rightRate
          ? rateNumber(rightRate.spotBuy)
          : null;
    const rightSell =
      rightCurrency === "CNY"
        ? 100
        : rightRate
          ? rateNumber(rightRate.spotSell)
          : null;
    if (
      leftBuy === null ||
      leftSell === null ||
      rightBuy === null ||
      rightSell === null
    ) {
      return [];
    }
    const rightPerLeft =
      leftCurrency === "CNY"
        ? 100 / rightSell
        : rightCurrency === "CNY"
          ? leftBuy / 100
          : leftBuy / rightSell;
    const leftPerRight =
      rightCurrency === "CNY"
        ? 100 / leftSell
        : leftCurrency === "CNY"
          ? rightBuy / 100
          : rightBuy / leftSell;
    const rateText =
      leftCurrency === "CNY"
        ? calcDirection === "ltr"
          ? String(rightSell)
          : String(rightBuy)
        : rightCurrency === "CNY"
          ? calcDirection === "ltr"
            ? String(leftBuy)
            : String(leftSell)
          : calcDirection === "ltr"
            ? `1 ${leftCurrency} = ${rightPerLeft.toFixed(4)} ${rightCurrency}`
            : `1 ${rightCurrency} = ${leftPerRight.toFixed(4)} ${leftCurrency}`;
    return [
      {
        bank: bank.label,
        rightPerLeft,
        leftPerRight,
        rateText,
        label:
          leftCurrency === "CNY"
            ? calcDirection === "ltr"
              ? "银行卖出(购汇)"
              : "银行买入(结汇)"
            : rightCurrency === "CNY"
              ? calcDirection === "ltr"
                ? "银行买入(结汇)"
                : "银行卖出(购汇)"
              : "兑换",
      },
    ];
  });
  const calcQuote = pairQuotes.reduce<{
    bank: string;
    factor: number;
    rateText: string;
    label: string;
  } | null>((best, quote) => {
    const factor =
      calcDirection === "ltr" ? quote.rightPerLeft : quote.leftPerRight;
    return !best || factor > best.factor
      ? {
          bank: quote.bank,
          factor,
          rateText: quote.rateText,
          label: quote.label,
        }
      : best;
  }, null);
  const calcFactor = calcQuote?.factor ?? null;
  const leftAmountNumber = Number.parseFloat(leftAmount);
  const calcLeftCurrency = leftCurrency;
  const calcRightCurrency = rightCurrency;
  const directionLabel =
    leftCurrency === "CNY" && rightCurrency !== "CNY"
      ? calcDirection === "ltr"
        ? "购汇"
        : "结汇"
      : rightCurrency === "CNY" && leftCurrency !== "CNY"
        ? calcDirection === "ltr"
          ? "结汇"
          : "购汇"
        : "兑换";
  const convertLeft = (value: number) =>
    calcFactor === null
      ? ""
      : (calcDirection === "ltr"
          ? value * calcFactor
          : value / calcFactor
        ).toFixed(2);
  const convertRight = (value: number) =>
    calcFactor === null
      ? ""
      : (calcDirection === "ltr"
          ? value / calcFactor
          : value * calcFactor
        ).toFixed(2);

  useEffect(() => {
    if (calcFactor === null || !Number.isFinite(leftAmountNumber)) {
      setRightAmount("");
      return;
    }
    setRightAmount(
      (calcDirection === "ltr"
        ? leftAmountNumber * calcFactor
        : leftAmountNumber / calcFactor
      ).toFixed(2),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftCurrency, rightCurrency, calcDirection, calcFactor]);

  function updateLeftAmount(value: string) {
    setLeftAmount(value);
    const parsed = Number.parseFloat(value);
    setRightAmount(Number.isFinite(parsed) ? convertLeft(parsed) : "");
  }

  function updateRightAmount(value: string) {
    setRightAmount(value);
    const parsed = Number.parseFloat(value);
    setLeftAmount(Number.isFinite(parsed) ? convertRight(parsed) : "");
  }

  function currencyName(code: string) {
    if (code === "CNY") return "人民币";
    const label = CURRENCY_LABELS[code];
    if (label) return label;
    for (const bank of ORDERED_BANKS) {
      const name = banks?.[bank.key]?.rates.find(
        (rate) => rate.code === code,
      )?.name;
      if (name && name !== code) return name;
    }
    return code;
  }

  function selectRightCurrency(code: string) {
    if (code === leftCurrency) return;
    setRightCurrency(code);
    writeForexPair(leftCurrency, code);
  }

  return (
    <Shell title={`${selectedCode} ${selectedName} 外汇牌价`}>
      <PageHeading
        title="外汇牌价对比"
        description={
          isCrossPair
            ? "选择两种外币，对比各银行外汇买卖牌价。"
            : "选择货币，对比多家银行人民币对外币牌价。"
        }
        action={
          <button
            type="button"
            className="quiet-button min-h-10"
            onClick={() => void load()}
            disabled={busyRef.current || loading}
          >
            {loading ? <Spinner size={15} /> : <RefreshCw size={15} />}
            刷新
          </button>
        }
      />

      {error && (
        <div className="mt-3 rounded-lg border border-amber-200/60 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
          {data ? "，当前显示上次获取的数据。" : ""}
        </div>
      )}
      {data?.errors.map((message) => (
        <div
          key={message}
          className="mt-3 rounded-lg border border-amber-200/60 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
        >
          {message}
        </div>
      ))}

      {loading && !data ? (
        <div className="panel mt-3 grid min-h-56 place-items-center gap-2 text-sm text-muted">
          <Spinner size={24} />
          <span>正在获取各家银行牌价…</span>
        </div>
      ) : data ? (
        <>
          <section className="panel mt-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">结售汇计算</h2>
                <p className="mt-1 text-xs text-muted">
                  按当前货币各银行最优价，两侧金额均可修改。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="rounded-full bg-accent/10 px-3 py-1 font-mono font-bold text-accent-ink">
                  {leftCurrency}/{rightCurrency} · {currencyName(leftCurrency)}/
                  {currencyName(rightCurrency)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  {countdown > 0 ? `${countdown} 秒后刷新` : "正在刷新"}
                </span>
                {data?.fetchedAt && (
                  <span>页面更新：{formatFetchedAt(data.fetchedAt)}</span>
                )}
              </div>
            </div>

            <div className="mt-3 grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div className="min-w-0 rounded-xl border border-line p-3">
                <p className="text-xs font-semibold text-muted">金额</p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    className="min-w-0 flex-1 bg-transparent font-mono text-xl font-bold text-ink outline-none sm:text-2xl"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={leftAmount}
                    onChange={(event) => updateLeftAmount(event.target.value)}
                    aria-label={`金额（${calcLeftCurrency}）`}
                  />
                  <select
                    className="w-[7.5rem] max-w-[45%] shrink-0 rounded bg-soft px-1.5 py-1 text-xs font-bold text-ink outline-none"
                    value={leftCurrency}
                    onChange={(event) => {
                      const code = event.target.value;
                      if (code === rightCurrency) return;
                      setLeftCurrency(code);
                      writeForexPair(code, rightCurrency);
                    }}
                    aria-label="选择左侧货币"
                  >
                    {currencyChoices.map((code) => (
                      <option
                        key={code}
                        value={code}
                        disabled={code === rightCurrency}
                      >
                        {code} · {currencyName(code)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center gap-1">
                <span className="text-xs font-bold text-muted">
                  {directionLabel}
                </span>
                <button
                  type="button"
                  className="grid size-10 place-items-center rounded-full border border-line bg-surface text-muted transition hover:border-accent/60 hover:text-accent-ink"
                  onClick={() => {
                    const nextLeft = rightCurrency;
                    const nextRight = leftCurrency;
                    setLeftCurrency(nextLeft);
                    setRightCurrency(nextRight);
                    writeForexPair(nextLeft, nextRight);
                  }}
                  aria-label="交换两侧货币"
                  title="交换两侧货币"
                >
                  <ArrowRight
                    size={16}
                    className={calcDirection === "ltr" ? "" : "hidden"}
                  />
                  <ArrowLeft
                    size={16}
                    className={calcDirection === "rtl" ? "" : "hidden"}
                  />
                </button>
              </div>

              <div className="min-w-0 rounded-xl border border-line p-3">
                <p className="text-xs font-semibold text-muted">金额</p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    className="min-w-0 flex-1 bg-transparent font-mono text-xl font-bold text-ink outline-none disabled:opacity-50 sm:text-2xl"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={rightAmount}
                    onChange={(event) => updateRightAmount(event.target.value)}
                    disabled={calcFactor === null}
                    aria-label={`金额（${calcRightCurrency}）`}
                  />
                  <select
                    className="w-[7.5rem] max-w-[42%] shrink-0 rounded bg-soft px-1.5 py-1 text-xs font-bold text-ink outline-none"
                    value={rightCurrency}
                    onChange={(event) =>
                      selectRightCurrency(event.target.value)
                    }
                    aria-label="选择右侧货币"
                  >
                    {currencyChoices.map((code) => (
                      <option
                        key={code}
                        value={code}
                        disabled={code === leftCurrency}
                      >
                        {code} · {currencyName(code)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs text-muted">
              左侧货币兑换右侧货币；箭头交换两侧货币，按当前方向最优价估算。
            </p>
            {calcQuote && (
              <p className="mt-2 text-xs text-muted">
                当前使用：
                <span className="font-semibold text-ink">
                  {calcQuote.bank}
                </span>{" "}
                {calcQuote.label}{" "}
                <span className="font-mono font-bold text-ink">
                  {formatRate(calcQuote.rateText)}
                </span>
              </p>
            )}
            {calcFactor === null && (
              <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                当前货币对暂无可用牌价。
              </p>
            )}
          </section>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full border border-line bg-soft p-1 text-xs font-semibold">
              <button
                type="button"
                className={`rounded-full px-3 py-1.5 transition ${
                  viewMode === "banks"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted"
                }`}
                onClick={() => setViewMode("banks")}
                aria-pressed={viewMode === "banks"}
              >
                各银行
              </button>
              <button
                type="button"
                className={`rounded-full px-3 py-1.5 transition ${
                  viewMode === "price"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted"
                }`}
                onClick={() => setViewMode("price")}
                aria-pressed={viewMode === "price"}
              >
                按价格查看
              </button>
              <button
                type="button"
                className={`rounded-full px-3 py-1.5 transition ${
                  viewMode === "best"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted"
                }`}
                onClick={() => setViewMode("best")}
                aria-pressed={viewMode === "best"}
              >
                最优银行
              </button>
              <button
                type="button"
                className={`rounded-full px-3 py-1.5 transition ${
                  viewMode === "bugs"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted"
                }`}
                onClick={() => setViewMode("bugs")}
                aria-pressed={viewMode === "bugs"}
              >
                投机倒把
              </button>
            </div>
            <span className="text-xs text-muted">
              {viewMode === "price"
                ? "每列按价格排序，同价时间较新在前"
                : viewMode === "best"
                  ? "人民币购汇、结汇各取最优两家"
                  : viewMode === "bugs"
                    ? "仅展示卖出价低于买入价且获利 ≥1% 的组合"
                    : "同一货币下对比各银行"}
            </span>
          </div>

          {viewMode === "banks" ? (
            <section className="panel mt-3 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="mx-auto w-full min-w-[210px] table-fixed border-collapse text-sm sm:min-w-[760px]">
                  <thead>
                    <tr className="border-b border-line bg-soft/60 text-xs text-muted">
                      <th className="w-[200px] px-3 py-3 text-center font-semibold sm:w-[300px] sm:px-4">
                        银行
                      </th>
                      {TABLE_COLUMNS.map((column) => (
                        <th
                          key={column.key}
                          className="px-4 py-3 text-center font-semibold"
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bankRows.map(
                      ({ bank, bankData, rate, originalRate, isPromo }) => (
                        <tr
                          key={bank.key}
                          className={`border-b border-line/70 last:border-0 ${
                            isPromo ? "bg-amber-50/40 dark:bg-amber-950/20" : ""
                          }`}
                        >
                          <td className="px-3 py-4 text-center sm:px-4">
                            <div className="flex min-w-0 items-center justify-center gap-2">
                              <SmartImage
                                src={bank.logoUrl}
                                alt=""
                                className="size-5 shrink-0"
                                imgClassName="size-full object-contain"
                                spinnerSize={10}
                              />
                              <a
                                className="min-w-0 break-words font-semibold text-ink transition hover:text-accent hover:underline"
                                href={bank.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {bank.label}
                              </a>
                              {isPromo && (
                                <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                  五折
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-muted">
                              {bankData?.updatedAt
                                ? formatBankTime(bankData.updatedAt)
                                : bankData
                                  ? formatUpdateDate()
                                  : "暂无数据"}
                            </p>
                          </td>
                          {TABLE_COLUMNS.map((column) => {
                            const best = bestValue(
                              displayRates,
                              column.key,
                              column.higherIsBetter,
                            );
                            const value = rate
                              ? rateNumber(rate[column.key])
                              : null;
                            const isBest = value !== null && best === value;
                            const cellKey = `${bank.key}:${column.key}`;
                            const changed = changedCells.has(cellKey);
                            const originalValue =
                              isPromo && originalRate
                                ? originalRate[column.key]
                                : "";
                            return (
                              <td
                                key={column.key}
                                className={`px-4 py-4 text-center font-mono ${
                                  isBest
                                    ? "bg-emerald-100/80 font-bold text-emerald-900 dark:bg-emerald-400/30 dark:text-emerald-50"
                                    : ""
                                }`}
                              >
                                {originalValue && (
                                  <span className="block text-xs font-normal text-muted line-through sm:text-sm">
                                    {formatRate(originalValue)}
                                  </span>
                                )}
                                <span
                                  key={changed ? `changed-${pulse}` : "value"}
                                  className={changed ? "rate-changed" : ""}
                                >
                                  {rate ? formatRate(rate[column.key]) : "—"}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted">
                <span>
                  {isCrossPair
                    ? "外汇买卖牌价按 1 单位基础货币报价；仅比较银行买入/卖出。"
                    : "牌价以外币 100 为单位；仅比较银行买入/卖出，兴业银行买入、卖出均按现汇价五折参与比较。"}
                </span>
                <span>实际成交价以各银行网点为准。</span>
              </div>
            </section>
          ) : viewMode === "bugs" ? (
            <section className="panel mt-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-ink">投机倒把</h3>
                  <p className="mt-0.5 text-xs text-muted">
                    跨银行及同银行内部：各货币对卖出价低于买入价且获利 ≥1%
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                  {bugAlerts.length} 条
                </span>
              </div>
              {bugAlerts.length ? (
                <div className="overflow-x-auto">
                  <table className="mx-auto w-full min-w-[720px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line bg-soft/60 text-xs text-muted">
                        <th className="px-4 py-3 text-center font-semibold">
                          货币对
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          中间货币
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          买入银行
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          买入价
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          卖出银行
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          卖出价
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          价差
                        </th>
                        <th className="px-4 py-3 text-center font-semibold">
                          获利
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {bugAlerts.map((alert) => (
                        <tr
                          key={`${alert.pair}-${alert.buyBank}-${alert.sellBank}`}
                          className="border-b border-line/70 last:border-0"
                        >
                          <td className="px-4 py-3 text-center font-mono font-semibold text-ink">
                            {alert.pair}
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-muted">
                            {alert.middle}
                          </td>
                          <td className="px-4 py-3 text-center text-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <SmartImage
                                src={
                                  BANKS.find(
                                    (bank) => bank.label === alert.buyBank,
                                  )?.logoUrl || ""
                                }
                                alt=""
                                className="size-4 shrink-0"
                                imgClassName="size-full object-contain"
                                spinnerSize={8}
                              />
                              {alert.buyBank}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {alert.buyPrice.toFixed(4).replace(/\.?0+$/, "")}
                          </td>
                          <td className="px-4 py-3 text-center text-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <SmartImage
                                src={
                                  BANKS.find(
                                    (bank) => bank.label === alert.sellBank,
                                  )?.logoUrl || ""
                                }
                                alt=""
                                className="size-4 shrink-0"
                                imgClassName="size-full object-contain"
                                spinnerSize={8}
                              />
                              {alert.sellBank}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {alert.sellPrice.toFixed(4).replace(/\.?0+$/, "")}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            +{alert.spread.toFixed(4).replace(/\.?0+$/, "")}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold text-ink">
                            {(alert.ratio * 100).toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-4 py-10 text-center text-sm text-muted">
                  当前没有卖出价低于买入价且获利 ≥1% 的组合。
                </div>
              )}
            </section>
          ) : viewMode === "best" ? (
            <BestRatesPanel data={data} />
          ) : (
            <section className="panel mt-3 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="mx-auto w-full min-w-[360px] table-fixed border-collapse text-sm sm:min-w-[520px]">
                  <thead>
                    <tr className="border-b border-line bg-soft/60 text-xs text-muted">
                      {TABLE_COLUMNS.map((column) => (
                        <th
                          key={column.key}
                          className="w-1/2 px-3 py-3 text-center font-semibold"
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: priceRowCount }).map((_, rank) => (
                      <tr
                        key={rank}
                        className="border-b border-line/70 last:border-0"
                      >
                        {priceColumns.map((items, columnIndex) => {
                          const item = items[rank];
                          const column = TABLE_COLUMNS[columnIndex];
                          const changed = item
                            ? changedCells.has(
                                `${item.row.bank.key}:${column.key}`,
                              )
                            : false;
                          const originalValue =
                            item?.row.isPromo && item.row.originalRate
                              ? item.row.originalRate[column.key]
                              : "";
                          return (
                            <td
                              key={column.key}
                              className={`px-3 py-3 text-center align-top ${
                                rank === 0
                                  ? "bg-emerald-100/80 dark:bg-emerald-400/30"
                                  : ""
                              }`}
                            >
                              {item ? (
                                <div className="flex min-w-0 flex-col gap-1">
                                  <div className="flex min-w-0 items-center justify-center gap-1.5">
                                    <SmartImage
                                      src={item.row.bank.logoUrl}
                                      alt=""
                                      className="size-4 shrink-0"
                                      imgClassName="size-full object-contain"
                                      spinnerSize={8}
                                    />
                                    <span className="min-w-0 break-words text-sm font-semibold text-muted">
                                      {item.row.bank.label}
                                    </span>
                                    {item.row.isPromo && (
                                      <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                        五折
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center justify-center gap-2">
                                    <span className="flex items-center gap-1">
                                      {originalValue && (
                                        <span className="text-xs font-normal text-muted line-through">
                                          {formatRate(originalValue)}
                                        </span>
                                      )}
                                      <span
                                        key={
                                          changed ? `changed-${pulse}` : "value"
                                        }
                                        className={
                                          changed
                                            ? "rate-changed font-mono font-bold text-ink"
                                            : "font-mono font-bold text-ink"
                                        }
                                      >
                                        {formatRate(
                                          item.row.rate?.[column.key] || "",
                                        )}
                                      </span>
                                    </span>
                                    <span className="text-xs font-normal text-muted">
                                      {formatBankTime(
                                        item.row.bankData?.updatedAt || "",
                                      )}
                                    </span>
                                  </div>
                                </div>
                              ) : null}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-line px-4 py-3 text-xs text-muted">
                两列分别按价格排序，方格内为对应银行和价格。
              </div>
            </section>
          )}
        </>
      ) : null}
    </Shell>
  );
}

type BestQuote = {
  bank: (typeof BANKS)[number];
  rate: string;
  updatedAt: string;
};

type BestRow = {
  code: string;
  name: string;
  buy: BestQuote[];
  sell: BestQuote[];
};

function buildBestRows(data: ForexPayload | null): BestRow[] {
  const groups = new Map<
    string,
    {
      name: string;
      buys: { bank: (typeof BANKS)[number]; value: number; rate: string; updatedAt: string }[];
      sells: { bank: (typeof BANKS)[number]; value: number; rate: string; updatedAt: string }[];
    }
  >();
  for (const bank of ORDERED_BANKS) {
    const bankData = data?.banks[bank.key];
    if (!bankData) continue;
    if (isPriceQuoteBelow(bankData.updatedAt)) continue;
    for (const rawRate of bankData.rates) {
      if (rawRate.code === "CNY") continue;
      const rate = bank.key === "cib" ? discountedCibRate(rawRate) : rawRate;
      if (!rate) continue;
      const buy = rateNumber(rate.spotBuy);
      const sell = rateNumber(rate.spotSell);
      if (buy === null || sell === null) continue;
      const group = groups.get(rate.code) || {
        name: currencyLabel(rate.code),
        buys: [],
        sells: [],
      };
      group.name = currencyLabel(rate.code) || group.name;
      group.buys.push({
        bank,
        value: buy,
        rate: rate.spotBuy,
        updatedAt: bankData.updatedAt,
      });
      group.sells.push({
        bank,
        value: sell,
        rate: rate.spotSell,
        updatedAt: bankData.updatedAt,
      });
      groups.set(rate.code, group);
    }
  }
  const priority = [
    "USD",
    "HKD",
    "EUR",
    "JPY",
    "GBP",
    "AUD",
    "CAD",
    "SGD",
    "CHF",
    "NZD",
    "THB",
    "KRW",
    "TWD",
    "MOP",
  ];
  return [...groups.entries()]
    .map(([code, group]) => ({
      code,
      name: group.name,
      buy: group.buys.sort((a, b) => b.value - a.value).slice(0, 2),
      sell: group.sells.sort((a, b) => a.value - b.value).slice(0, 2),
    }))
    .sort((a, b) => {
      const ai = priority.indexOf(a.code);
      const bi = priority.indexOf(b.code);
      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      }
      return a.code.localeCompare(b.code);
    });
}

function BestRatesPanel({ data }: { data: ForexPayload | null }) {
  const rows = useMemo(() => buildBestRows(data), [data]);
  const cell = (quote: BestQuote | undefined) =>
    quote ? (
      <div className="flex flex-col items-center gap-1">
        <span className="flex items-center gap-1.5">
          <SmartImage
            src={quote.bank.logoUrl}
            alt=""
            className="size-4 shrink-0"
            imgClassName="size-full object-contain"
            spinnerSize={8}
          />
          <a
            className="font-semibold text-ink hover:text-accent hover:underline"
            href={quote.bank.url}
            target="_blank"
            rel="noreferrer"
          >
            {quote.bank.label}
          </a>
        </span>
        <span className="font-mono text-base font-bold text-ink">
          {formatRate(quote.rate)}
        </span>
        {quote.updatedAt && (
          <span className="text-xs text-muted">
            {formatBankTime(quote.updatedAt)}
          </span>
        )}
      </div>
    ) : (
      <span className="text-muted">—</span>
    );
  const cellGroup = (quotes: BestQuote[]) => (
    <div className="flex flex-col items-center gap-3">
      {quotes.length ? (
        quotes.map((quote, index) => (
          <div key={`${quote.bank.key}-${quote.rate}-${index}`} className="w-full">
            {index > 0 && <div className="mx-auto mb-3 h-px w-20 bg-line" />}
            {cell(quote)}
          </div>
        ))
      ) : (
        <span className="text-muted">—</span>
      )}
    </div>
  );

  return (
    <section className="panel mt-3 overflow-hidden">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-bold text-ink">人民币兑换最优银行</h3>
        <p className="mt-0.5 text-xs text-muted">
          每种货币列出人民币购汇、结汇各自最优的两家银行。
        </p>
      </div>
      {!rows.length ? (
        <div className="px-4 py-10 text-center text-sm text-muted">
          暂无可比较的牌价。
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="mx-auto w-full min-w-[760px] table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-soft/60 text-xs text-muted">
                  <th className="w-[120px] px-4 py-3 text-center font-semibold">货币</th>
                  <th className="px-4 py-3 text-center font-semibold">购汇最优两家</th>
                  <th className="px-4 py-3 text-center font-semibold">结汇最优两家</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.code} className="border-b border-line/70 last:border-0">
                    <td className="px-3 py-4 text-center">
                      <a
                        className="font-mono font-bold text-ink hover:text-accent hover:underline"
                        href={`/forex/${row.code}`}
                      >
                        {row.code}
                      </a>
                      <p className="mt-0.5 text-xs text-muted">{row.name}</p>
                    </td>
                    <td className="px-4 py-4 text-center">{cellGroup(row.sell)}</td>
                    <td className="px-4 py-4 text-center">{cellGroup(row.buy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-4 py-3 text-xs text-muted">
            购汇为人民币换外币，取银行卖出价最低；结汇为外币换人民币，取银行买入价最高。牌价以外币 100 为单位，兴业银行为五折价。
          </div>
        </>
      )}
    </section>
  );
}
