import { ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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

type ForexPayload = {
  source: string;
  updatedAt: string;
  fetchedAt: string;
  rates: ForexRate[];
};

const COLUMNS = [
  "货币",
  "代码",
  "单位",
  "现汇买入",
  "现汇卖出",
  "现钞买入",
  "现钞卖出",
] as const;

function formatRefreshedAt(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function ForexPage() {
  const [data, setData] = useState<ForexPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [countdown, setCountdown] = useState(60);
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
      if (!response.ok || !("rates" in payload)) {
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

  return (
    <Shell title="外汇牌价">
      <PageHeading
        title="外汇牌价"
        description="兴业银行人民币对外币牌价，每 60 秒自动刷新。"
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

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm sm:px-5">
          <div className="min-w-0">
            <p className="font-semibold text-ink">
              {data?.source || "兴业银行人民币对外币牌价"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {data?.updatedAt ? `官网公布时间：${data.updatedAt}` : "正在获取最新牌价…"}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {countdown > 0 ? `${countdown} 秒后刷新` : "正在刷新"}
            </span>
            <a
              className="quiet-button min-h-8 px-2.5 text-xs"
              href="https://www.cib.com.cn/cn/homepage/FinServ/Info/foreign.html"
              target="_blank"
              rel="noreferrer"
            >
              官网
              <ExternalLink size={12} />
            </a>
          </div>
        </div>

        {error && (
          <div className="border-b border-amber-200/60 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200 sm:px-5">
            {error}
            {data ? "，当前显示上次获取的数据。" : ""}
          </div>
        )}

        {loading && !data ? (
          <div className="grid min-h-48 place-items-center gap-2 text-sm text-muted">
            <Spinner size={24} />
            <span>正在获取牌价…</span>
          </div>
        ) : data ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-soft/60 text-left text-xs text-muted">
                  {COLUMNS.map((column, index) => (
                    <th
                      key={column}
                      className={`whitespace-nowrap px-4 py-3 font-semibold ${
                        index >= 3 ? "text-right" : ""
                      }`}
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rates.map((rate) => (
                  <tr
                    key={`${rate.code}-${rate.name}`}
                    className="border-b border-line/70 last:border-0 hover:bg-soft/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">
                      {rate.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">
                      {rate.code}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {rate.unit}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono">
                      {rate.spotBuy}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono">
                      {rate.spotSell}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-muted">
                      {rate.cashBuy}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-muted">
                      {rate.cashSell}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
          <span>牌价以外币 100 为单位；以上资料仅供参考，以各分行实际成交汇率为准。</span>
          {data?.fetchedAt && (
            <span>页面更新时间：{formatRefreshedAt(data.fetchedAt)}</span>
          )}
        </div>
      </div>
    </Shell>
  );
}
