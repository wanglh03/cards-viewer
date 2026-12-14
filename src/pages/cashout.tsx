import { Calculator } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeading, Shell } from "../components/Shell";

const FEE_OPTIONS = [
  { value: "0.0038", label: "0.38%（信用卡）" },
  { value: "0.001", label: "0.10%" },
  { value: "0", label: "0%" },
] as const;

function numberValue(value: string) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatCurrency(value: number) {
  return value.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function resultTone(value: number) {
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-ink dark:text-white";
}

export function CashoutPage() {
  const [fullAmount, setFullAmount] = useState("");
  const [reduction, setReduction] = useState("");
  const [feeRate, setFeeRate] = useState<string>(FEE_OPTIONS[0].value);

  const results = useMemo(() => {
    const full = numberValue(fullAmount);
    const discount = numberValue(reduction);
    const rate = numberValue(feeRate);
    const netFull = full * (1 - rate);
    const personal = discount * (1 - rate);
    return {
      personal,
      other: netFull - discount,
      repay: netFull,
      personalRate: full > 0 ? personal / full : null,
      otherRate: full > 0 ? 1 - rate - discount / full : null,
      rate,
    };
  }, [feeRate, fullAmount, reduction]);

  return (
    <Shell title="套现计算">
      <PageHeading
        title="套现计算"
        description="输入满减金额，按费率计算个人套、找他人套和帮他人套的收益。"
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="panel p-5 sm:p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-ink dark:text-white">
              满（A）
              <input
                className="control mt-2 w-full font-mono"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={fullAmount}
                onChange={(event) => setFullAmount(event.target.value)}
                placeholder="如 1000"
              />
            </label>
            <label className="block text-sm font-semibold text-ink dark:text-white">
              减（B）
              <input
                className="control mt-2 w-full font-mono"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={reduction}
                onChange={(event) => setReduction(event.target.value)}
                placeholder="如 100"
              />
            </label>
          </div>

          <label className="mt-5 block text-sm font-semibold text-ink dark:text-white">
            费率
            <select
              className="control mt-2 w-full"
              value={feeRate}
              onChange={(event) => setFeeRate(event.target.value)}
            >
              {FEE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <p className="mt-5 border-t border-line pt-4 text-sm leading-6 text-muted">
            费率按当前选择的 {FEE_OPTIONS.find((item) => item.value === feeRate)?.label}
            计算。A 为满减门槛，B 为优惠金额。
          </p>
        </section>

        <section className="panel p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-accent">
              <Calculator size={20} />
            </span>
            <div>
              <p className="text-xs font-bold tracking-[0.12em] text-accent">
                计算结果
              </p>
              <h2 className="text-2xl font-bold text-ink dark:text-white">
                收益与返还
              </h2>
            </div>
          </div>

          <dl className="mt-7 grid gap-3">
            <Result
              label="个人套实际收益"
              formula="B × (1 - 费率)"
              value={results.personal}
            />
            <Result
              label="找他人套收益"
              formula="A × (1 - 费率) - B"
              value={results.other}
            />
            <Result
              label="帮他人套需返还"
              formula="A × (1 - 费率)"
              value={results.repay}
            />
            <RateResult
              label="个人套收益率"
              formula="B × (1 - 费率) ÷ A"
              value={results.personalRate}
            />
            <RateResult
              label="找他人套收益率"
              formula="1 - 费率 - B ÷ A"
              value={results.otherRate}
            />
          </dl>
        </section>
      </div>
    </Shell>
  );
}

function formatRate(value: number | null) {
  return value === null
    ? "—"
    : `${(value * 100).toFixed(2)}%`;
}

function RateResult({
  label,
  formula,
  value,
}: {
  label: string;
  formula: string;
  value: number | null;
}) {
  return (
    <div className="rounded-xl border border-line bg-soft/60 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-sm font-semibold text-ink dark:text-white">
          {label}
        </dt>
        <dd
          className={`font-mono text-xl font-bold ${
            value !== null && value < 0
              ? "text-red-600 dark:text-red-400"
              : "text-ink dark:text-white"
          }`}
        >
          {formatRate(value)}
        </dd>
      </div>
      <p className="mt-1 font-mono text-xs text-muted">{formula}</p>
    </div>
  );
}

function Result({
  label,
  formula,
  value,
}: {
  label: string;
  formula: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-line bg-soft/60 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-sm font-semibold text-ink dark:text-white">
          {label}
        </dt>
        <dd className={`font-mono text-xl font-bold ${resultTone(value)}`}>
          {formatCurrency(value)}
        </dd>
      </div>
      <p className="mt-1 font-mono text-xs text-muted">{formula}</p>
    </div>
  );
}
