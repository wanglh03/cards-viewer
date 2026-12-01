import { ArrowRightLeft, ExternalLink, RefreshCw } from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PageHeading, Shell } from "../components/Shell";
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
};

type BankKey = "cib" | "boc" | "abc" | "icbc" | "ccb" | "bocom" | "psbc";

type ForexPayload = {
  fetchedAt: string;
  banks: Record<BankKey, ForexBank | null>;
  errors: string[];
};

const BANKS: { key: BankKey; label: string; short: string; url: string }[] = [
  {
    key: "cib",
    label: "兴业银行",
    short: "兴业",
    url: "https://www.cib.com.cn/cn/homepage/FinServ/Info/foreign.html",
  },
  {
    key: "boc",
    label: "中国银行",
    short: "中行",
    url: "https://www.boc.cn/sourcedb/whpj/",
  },
  {
    key: "abc",
    label: "农业银行",
    short: "农行",
    url: "https://ewealth.abchina.com/ForeignExchange/ListPrice/",
  },
  {
    key: "icbc",
    label: "工商银行",
    short: "工行",
    url: "https://www.icbc.com.cn/ICBC/%E9%87%91%E8%9E%8D%E4%BF%A1%E6%81%AF/%E8%A1%8C%E6%83%85%E6%95%B0%E6%8D%AE/%E4%BA%BA%E6%B0%91%E5%B8%81%E5%8D%B3%E6%9C%9F%E5%A4%96%E6%B1%87%E7%89%8C%E4%BB%B7/",
  },
  {
    key: "ccb",
    label: "建设银行",
    short: "建行",
    url: "https://wealth.ccb.com/chn/forex/exchange-quotations.shtml",
  },
  {
    key: "bocom",
    label: "交通银行",
    short: "交行",
    url: "https://www.bankcomm.com/BankCommSite/shtml/jyjr/cn/7158/7161/8091/list.shtml",
  },
  {
    key: "psbc",
    label: "邮储银行",
    short: "邮储",
    url: "https://www.psbc.com/cn/common/bjfw/whpjcx/",
  },
];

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

function codeFromPath(path: string) {
  return path.match(/^\/forex\/([a-z]{3})$/i)?.[1]?.toUpperCase() || "";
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
  const mid = (buy + sell) / 2;
  return {
    ...rate,
    name: `${rate.name}（点差五折）`,
    spotBuy: (mid - (mid - buy) / 2).toFixed(4).replace(/\.?0+$/, ""),
    spotSell: (mid + (sell - mid) / 2).toFixed(4).replace(/\.?0+$/, ""),
    cashBuy: "",
    cashSell: "",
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
  const [calcDirection, setCalcDirection] = useState<"settle" | "sell">(
    "settle",
  );
  const [calcAmount, setCalcAmount] = useState("1000");
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const response = await fetch("/api/forex", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const payload = (await response.json()) as
        | ForexPayload
        | { error?: string };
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
        loadError instanceof Error ? loadError.message : "牌价获取失败，请稍后重试。",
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
      : options.includes("USD")
        ? "USD"
        : options[0] || "";

  useEffect(() => {
    if (!selected) return;
    const nextPath = `/forex/${selected}`;
    if (path !== nextPath) history.replaceState(null, "", nextPath);
  }, [path, selected]);

  const banks = data?.banks;
  const selectedRates = BANKS.map((bank) => {
    const bankData = banks?.[bank.key];
    return bankData?.rates.find((rate) => rate.code === selected);
  });
  const selectedName =
    selectedRates.find(Boolean)?.name || selected || "外汇";
  const selectedCode = selected || "—";
  const cibRate = banks?.cib?.rates.find((rate) => rate.code === selected);
  const promoRate = cibRate ? discountedCibRate(cibRate) : null;
  const calcRate = promoRate
    ? rateNumber(
        calcDirection === "settle" ? promoRate.spotBuy : promoRate.spotSell,
      )
    : null;
  const calcAmountNumber = Number.parseFloat(calcAmount);
  const calcResult =
    calcRate !== null &&
    Number.isFinite(calcAmountNumber) &&
    calcAmountNumber >= 0
      ? calcDirection === "settle"
        ? (calcAmountNumber * calcRate) / 100
        : (calcAmountNumber / calcRate) * 100
      : null;
  const calcInputCurrency = calcDirection === "settle" ? selectedCode : "CNY";
  const calcOutputCurrency =
    calcDirection === "settle" ? "CNY" : selectedCode;

  function currencyName(code: string) {
    for (const bank of BANKS) {
      const name = banks?.[bank.key]?.rates.find(
        (rate) => rate.code === code,
      )?.name;
      if (name) return name;
    }
    return code;
  }

  function selectCurrency(code: string) {
    if (!code || code === selected) return;
    history.pushState(null, "", `/forex/${code}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <Shell title={selected ? `${selected} ${selectedName} 外汇牌价` : "外汇牌价"}>
      <PageHeading
        title="外汇牌价对比"
        description="选择货币，对比多家银行人民币对外币牌价。"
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

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="block w-full max-w-sm text-sm font-semibold">
            选择货币
            <select
              className="control mt-1.5"
              value={selected}
              onChange={(event) => selectCurrency(event.target.value)}
              aria-label="选择货币"
            >
              {options.map((code) => {
                return (
                  <option key={code} value={code}>
                    {code} · {currencyName(code)}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {countdown > 0 ? `${countdown} 秒后刷新` : "正在刷新"}
            </span>
            {data?.fetchedAt && (
              <span>页面更新：{formatFetchedAt(data.fetchedAt)}</span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="rounded-full bg-accent/10 px-3 py-1 font-mono text-sm font-bold text-accent-ink">
            {selectedCode}
          </span>
          <span className="text-lg font-bold text-ink">{selectedName}</span>
          <span className="text-xs text-muted">单位：100</span>
        </div>
      </section>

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
          <section className="panel mt-3 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-soft/60 text-xs text-muted">
                  <th className="px-4 py-3 text-left font-semibold">银行</th>
                  {RATE_COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      className="px-4 py-3 text-right font-semibold"
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BANKS.map((bank, bankIndex) => {
                  const bankData = banks?.[bank.key];
                  const rate = selectedRates[bankIndex];
                  return (
                    <Fragment key={bank.key}>
                      <tr className="border-b border-line/70 last:border-0">
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink">
                              {bank.label}
                            </span>
                            <a
                              className="text-muted transition hover:text-accent"
                              href={bank.url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`打开${bank.label}官网牌价`}
                            >
                              <ExternalLink size={13} />
                            </a>
                          </div>
                          <p className="mt-1 text-xs text-muted">
                            {bankData?.updatedAt
                              ? `公布：${bankData.updatedAt}`
                              : "暂无数据"}
                          </p>
                        </td>
                        {RATE_COLUMNS.map((column) => {
                          const best = bestValue(
                            selectedRates,
                            column.key,
                            column.higherIsBetter,
                          );
                          const value = rate
                            ? rateNumber(rate[column.key])
                            : null;
                          const isBest = value !== null && best === value;
                          return (
                            <td
                              key={column.key}
                              className={`px-4 py-4 text-right font-mono ${
                                isBest
                                  ? "bg-emerald-50 font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                  : ""
                              }`}
                            >
                              <span>
                                {rate ? formatRate(rate[column.key]) : "—"}
                              </span>
                              {isBest && (
                                <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200">
                                  较优
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      {bank.key === "cib" && promoRate && (
                        <tr className="border-b border-line/70 bg-amber-50/50 dark:bg-amber-950/20">
                          <td className="px-4 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-ink">
                                兴业银行
                              </span>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                （点差五折）
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted">
                              {banks?.cib?.updatedAt
                                ? `公布：${banks?.cib?.updatedAt}`
                                : ""}
                            </p>
                          </td>
                          <td className="px-4 py-4 text-right font-mono font-bold text-amber-800 dark:text-amber-300">
                            {promoRate.spotBuy}
                          </td>
                          <td className="px-4 py-4 text-right font-mono font-bold text-amber-800 dark:text-amber-300">
                            {promoRate.spotSell}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-muted">
                            —
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-muted">
                            —
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted">
            <span>
              牌价以外币 100 为单位；“较优”为同列中更有利的价格，仅供参考。
            </span>
            <span>实际成交价以各银行网点为准。</span>
          </div>
        </section>
        {promoRate ? (
          <section className="panel mt-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">结售汇计算</h2>
                <p className="mt-1 text-xs text-muted">
                  按兴业银行点差五折优惠价估算，金额可自定义。
                </p>
              </div>
              <span className="rounded-full bg-accent/10 px-3 py-1 text-xs font-bold text-accent-ink">
                {selectedCode} · {selectedName}
              </span>
            </div>

            <div className="mt-4 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div>
                <div className="flex gap-1 rounded-lg bg-soft p-1 text-sm font-semibold">
                  <button
                    type="button"
                    className={`flex-1 rounded-md px-3 py-2 transition ${
                      calcDirection === "settle"
                        ? "bg-surface text-ink shadow-sm"
                        : "text-muted"
                    }`}
                    onClick={() => setCalcDirection("settle")}
                    aria-pressed={calcDirection === "settle"}
                  >
                    结汇
                  </button>
                  <button
                    type="button"
                    className={`flex-1 rounded-md px-3 py-2 transition ${
                      calcDirection === "sell"
                        ? "bg-surface text-ink shadow-sm"
                        : "text-muted"
                    }`}
                    onClick={() => setCalcDirection("sell")}
                    aria-pressed={calcDirection === "sell"}
                  >
                    售汇
                  </button>
                </div>
                <label className="mt-3 block text-xs font-semibold text-muted">
                  金额（{calcInputCurrency}）
                  <input
                    className="control mt-1.5 text-base"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={calcAmount}
                    onChange={(event) => setCalcAmount(event.target.value)}
                    aria-label={`结售汇金额（${calcInputCurrency}）`}
                  />
                </label>
              </div>

              <div className="flex items-center justify-center md:pb-1">
                <button
                  type="button"
                  className="quiet-button min-h-10"
                  onClick={() =>
                    setCalcDirection((direction) =>
                      direction === "settle" ? "sell" : "settle",
                    )
                  }
                  aria-label="交换两侧货币"
                >
                  <ArrowRightLeft size={15} />
                  交换
                </button>
              </div>

              <div className="rounded-xl bg-soft p-4">
                <p className="text-xs font-semibold text-muted">可兑换</p>
                <p className="mt-1 break-words font-mono text-2xl font-bold text-ink">
                  {calcResult !== null ? formatAmount(calcResult) : "—"}
                  <span className="ml-1 text-sm font-semibold text-muted">
                    {calcOutputCurrency}
                  </span>
                </p>
                <p className="mt-2 text-xs text-muted">
                  {calcDirection === "settle"
                    ? `1 ${selectedCode} = ${calcRate !== null ? (calcRate / 100).toFixed(4) : "—"} CNY`
                    : `1 CNY = ${calcRate !== null ? (100 / calcRate).toFixed(4) : "—"} ${selectedCode}`}
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs text-muted">
              结汇：外币换人民币，按优惠现汇买入价；售汇：人民币换外币，按优惠现汇卖出价。结果仅供参考。
            </p>
          </section>
        ) : (
          <section className="panel mt-3 p-4 text-sm text-muted sm:p-5">
            当前货币暂无兴业银行优惠牌价，无法计算。
          </section>
        )}
        </>
      ) : null}
    </Shell>
  );
}
