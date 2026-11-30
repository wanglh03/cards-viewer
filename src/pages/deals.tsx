import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { PageHeading, Shell } from "../components/Shell";
import { SmartImage } from "../components/SmartImage";
import { Empty, Loading, SegmentedControl } from "../components/ui";
import { getIssuerValue, organizationLogo } from "../lib/data";
import { useCards } from "../lib/hooks";
import type { Card } from "../lib/types";
import {
  ACTIVITY_AREA_LABELS,
  DEAL_CARD_TYPES,
  DEAL_CARD_TYPE_LABELS,
  DEAL_ORGANIZATIONS,
  DEAL_REGIONS,
  DEAL_REGION_LABELS,
  DEAL_REGISTRATION_LABELS,
  DEAL_TYPE_LABELS,
  activityAreaText,
  emptyDealInput,
  isPastDeadline,
  regionLabels,
  type ActivityArea,
  type Deal,
  type DealInput,
  type DealRegistration,
  type DealType,
} from "../lib/deals";

const DEALS_API = "/api/deals";
const ALL = "all";

type DealsResponse = { deals: Deal[] };
type DealResponse = { deal: Deal };
type SessionResponse = { authenticated: boolean };

type BankOption = {
  value: string;
  label: string;
  selectLabel: string;
  tag: string;
  regionKey: string;
  regionLabel: string;
  issuanceRegion: string;
  province: string;
  logoUrl: string;
};

type BankRegionOption = { value: string; label: string };

function bankGroup(tag: string) {
  if (tag === "state") return 0;
  if (tag === "stock") return 1;
  if (tag === "foreign") return 2;
  return 3;
}

function buildBankOptions(cards: Card[]): BankOption[] {
  const options = new Map<string, BankOption>();
  cards.forEach((card) => {
    const value = getIssuerValue(card);
    if (!value || options.has(value)) return;
    const tag = card.bankTag || "";
    const province = card.province || "";
    const label = card.bankNativeName || card.issuer || value;
    const local =
      card.region === "CN" &&
      tag !== "state" &&
      tag !== "stock" &&
      tag !== "foreign";
    const selectLabel = local ? `(${province || "其他"})${label}` : label;
    options.set(value, {
      value,
      label,
      selectLabel,
      tag,
      regionKey: card.region || "OTHER",
      regionLabel: DEAL_REGION_LABELS[card.region] || card.region || "其他",
      issuanceRegion: card.region,
      province,
      logoUrl: card.bankLogoUrl || "",
    });
  });
  return [...options.values()];
}

function bankRegionOptions(banks: BankOption[]): BankRegionOption[] {
  const regions = new Map<string, string>();
  banks.forEach((bank) => {
    regions.set(bank.regionKey, bank.regionLabel);
  });
  return [...regions.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => {
      if (a.value === "CN") return -1;
      if (b.value === "CN") return 1;
      return a.label.localeCompare(b.label, "zh-CN");
    });
}

function formatDate(value: string) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function deadlineText(deal: Deal) {
  if (!deal.deadline) return "未设置截止日期";
  return isPastDeadline(deal.deadline)
    ? `已截止 · ${formatDate(deal.deadline)}`
    : `截止 ${formatDate(deal.deadline)}`;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || "请求失败，请稍后重试。");
  }
  return data;
}

function organizationText(deal: Deal) {
  if (deal.type === "bank") return deal.bankName || deal.bank || "银行活动";
  return deal.organizations.join("、") || "卡组织活动";
}

function DealRegistrationBadge({ deal }: { deal: Deal }) {
  const required = deal.registration === "required";
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
        required
          ? "border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-300"
          : "border-line bg-soft text-muted"
      }`}
    >
      {DEAL_REGISTRATION_LABELS[deal.registration] ||
        DEAL_REGISTRATION_LABELS.required}
    </span>
  );
}

function DealOrganizationLogos({ deal }: { deal: Deal }) {
  if (!deal.organizations.length) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {deal.organizations.map((organization) =>
        organizationLogo(organization) ? (
          <SmartImage
            key={organization}
            src={organizationLogo(organization)}
            alt=""
            className="size-4 shrink-0"
            imgClassName="size-full object-contain"
            spinnerSize={8}
          />
        ) : null,
      )}
    </span>
  );
}

function DealIssuer({
  deal,
  bankLogoUrl,
}: {
  deal: Deal;
  bankLogoUrl?: string;
}) {
  if (deal.type === "bank") {
    const logoSrc = deal.bankLogoUrl || bankLogoUrl || "";
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {logoSrc && (
          <SmartImage
            src={logoSrc}
            alt=""
            className="size-5 shrink-0"
            imgClassName="size-full object-contain"
            spinnerSize={10}
          />
        )}
        <span>{deal.bankName || deal.bank}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {deal.organizations.map((organization) => (
        <span key={organization} className="inline-flex items-center gap-1.5">
          {organizationLogo(organization) && (
            <SmartImage
              src={organizationLogo(organization)}
              alt=""
              className="size-4 shrink-0"
              imgClassName="size-full object-contain"
              spinnerSize={8}
            />
          )}
          <span>{organization}</span>
        </span>
      ))}
    </span>
  );
}

async function shareDeal(deal: Deal) {
  const url = `${location.origin}/deals/${deal.id}`;
  const data = { title: deal.title, text: deal.title, url };
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    window.alert("活动链接已复制。");
  } catch {
    window.prompt("复制活动链接", url);
  }
}

function cardTypeText(deal: Deal) {
  if (!deal.cardTypes.length) return "全部卡类别";
  return deal.cardTypes
    .map((type) => DEAL_CARD_TYPE_LABELS[type] || type)
    .join("、");
}

function shortIssuanceText(values: string[]) {
  const text = regionLabels(values);
  return text.length > 10 ? `${text.slice(0, 10)}…` : text;
}

function activityRegionText(deal: Deal) {
  return activityAreaText(deal);
}

function issuersFromDeals(deals: Deal[]) {
  const values = new Set<string>();
  deals.forEach((deal) => deal.organizations.forEach((org) => values.add(org)));
  return [...values];
}

export function DealsPage({ path }: { path: string }) {
  const detailId = useMemo(() => {
    const match = path.match(/^\/deals\/(\d+)$/);
    return match ? Number(match[1]) : null;
  }, [path]);

  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [organization, setOrganization] = useState(ALL);
  const [query, setQuery] = useState("");

  const needsBankLogos = useMemo(
    () => deals.some((deal) => deal.type === "bank" && !deal.bankLogoUrl),
    [deals],
  );
  const { cards } = useCards("gallery", authenticated || needsBankLogos);
  const bankOptions = useMemo(() => buildBankOptions(cards), [cards]);
  const bankLogoByValue = useMemo(() => {
    const map = new Map<string, string>();
    cards.forEach((card) => {
      const value = getIssuerValue(card);
      if (value && !map.has(value)) map.set(value, card.bankLogoUrl);
    });
    return map;
  }, [cards]);
  const bankLogoFor = (deal: Deal) =>
    deal.bankLogoUrl || bankLogoByValue.get(deal.bank) || "";

  const loadDeals = async () => {
    setLoadError("");
    try {
      const data = await fetchJson<DealsResponse>(DEALS_API);
      setDeals(data.deals);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "活动加载失败。");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDeals();
  }, []);

  useEffect(() => {
    fetchJson<SessionResponse>(`${DEALS_API}/session`)
      .then((data) => setAuthenticated(data.authenticated))
      .catch(() => setAuthenticated(false));
  }, []);

  const organizations = useMemo(() => issuersFromDeals(deals), [deals]);
  const filteredDeals = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase("zh-CN");
    return deals.filter((deal) => {
      if (organization !== ALL && !deal.organizations.includes(organization))
        return false;
      if (!keyword) return true;
      return [
        deal.title,
        deal.description,
        deal.bankName,
        deal.organizations.join(" "),
        deal.cardTypes.join(" "),
        activityRegionText(deal),
      ]
        .join(" ")
        .toLocaleLowerCase("zh-CN")
        .includes(keyword);
    });
  }, [deals, organization, query]);

  const selectedDeal = detailId
    ? deals.find((deal) => deal.id === detailId) || null
    : null;

  const openNewEditor = () => {
    setEditingDeal(null);
    setFormError("");
    setEditorOpen(true);
  };

  const openEditEditor = (deal: Deal) => {
    setEditingDeal(deal);
    setFormError("");
    setEditorOpen(true);
  };

  const saveDeal = async (input: DealInput) => {
    setSaving(true);
    setFormError("");
    try {
      const url = editingDeal ? `${DEALS_API}/${editingDeal.id}` : DEALS_API;
      const data = await fetchJson<DealResponse>(url, {
        method: editingDeal ? "PUT" : "POST",
        body: JSON.stringify(input),
      });
      setDeals((current) => {
        const next = editingDeal
          ? current.map((deal) => (deal.id === data.deal.id ? data.deal : deal))
          : [...current, data.deal];
        return next.sort(
          (a, b) => a.deadline.localeCompare(b.deadline) || a.id - b.id,
        );
      });
      setEditorOpen(false);
      setEditingDeal(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "保存失败。");
    } finally {
      setSaving(false);
    }
  };

  const deleteDeal = async (deal: Deal) => {
    if (!window.confirm(`确定删除「${deal.title}」？此操作不可撤销。`)) return;
    try {
      await fetchJson<{ ok: boolean }>(`${DEALS_API}/${deal.id}`, {
        method: "DELETE",
      });
      setDeals((current) => current.filter((item) => item.id !== deal.id));
      setEditorOpen(false);
      setEditingDeal(null);
      if (detailId === deal.id) {
        history.pushState(null, "", "/deals");
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "删除失败。");
    }
  };

  return (
    <Shell title={selectedDeal?.title || "卡片活动"}>
      {detailId ? (
        selectedDeal ? (
          <DealDetail
            deal={selectedDeal}
            bankLogoUrl={bankLogoFor(selectedDeal)}
            authenticated={authenticated}
            onEdit={() => openEditEditor(selectedDeal)}
          />
        ) : loading ? (
          <Loading label="正在加载活动" />
        ) : (
          <div className="grid gap-5">
            <a className="quiet-button w-fit" href="/deals">
              <ArrowLeft size={16} />
              返回活动列表
            </a>
            <Empty text={loadError || "没有找到这个活动。"} />
          </div>
        )
      ) : (
        <>
          <PageHeading
            title="卡片活动"
            description="卡组织与银行的最新用卡活动，按截止日期排序。"
            action={
              authenticated ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={openNewEditor}
                >
                  <Plus size={16} />
                  新增活动
                </button>
              ) : undefined
            }
          />

          <div className="panel mb-6 grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <label className="relative block">
              <Search
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                className="control pl-10"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索活动、银行或卡组织"
                aria-label="搜索活动"
              />
            </label>
            <div className="flex flex-wrap gap-1.5" aria-label="卡组织筛选">
              <button
                type="button"
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  organization === ALL
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-surface text-muted hover:border-accent"
                }`}
                onClick={() => setOrganization(ALL)}
              >
                全部
              </button>
              {organizations.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    organization === item
                      ? "border-accent bg-accent text-white"
                      : "border-line bg-surface text-muted hover:border-accent"
                  }`}
                  onClick={() => setOrganization(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <Loading label="正在加载活动" />
          ) : loadError ? (
            <Empty text={loadError} />
          ) : filteredDeals.length ? (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {filteredDeals.map((deal) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  bankLogoUrl={bankLogoFor(deal)}
                  authenticated={authenticated}
                  onEdit={() => openEditEditor(deal)}
                />
              ))}
            </div>
          ) : (
            <Empty
              text={deals.length ? "没有符合筛选条件的活动。" : "暂无活动。"}
            />
          )}
        </>
      )}

      {editorOpen && authenticated && (
        <DealEditor
          key={editingDeal?.id || "new"}
          deal={editingDeal}
          banks={bankOptions}
          saving={saving}
          error={formError}
          onDelete={editingDeal ? () => deleteDeal(editingDeal) : undefined}
          onCancel={() => {
            setEditorOpen(false);
            setEditingDeal(null);
          }}
          onSubmit={saveDeal}
        />
      )}
    </Shell>
  );
}

function DealCard({
  deal,
  bankLogoUrl,
  authenticated,
  onEdit,
}: {
  deal: Deal;
  bankLogoUrl: string;
  authenticated: boolean;
  onEdit: () => void;
}) {
  const expired = isPastDeadline(deal.deadline);
  return (
    <article
      className={`panel relative cursor-pointer p-5 pb-3 transition hover:border-accent/60 ${
        expired ? "opacity-65" : ""
      }`}
      role="link"
      tabIndex={0}
      aria-label={`查看活动：${deal.title}`}
      onClick={(event) => {
        if ((event.target as Element).closest("a,button")) return;
        history.pushState(null, "", `/deals/${deal.id}`);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.target !== event.currentTarget)
          return;
        event.preventDefault();
        history.pushState(null, "", `/deals/${deal.id}`);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }}
    >
      {deal.iconUrl && (
        <div className="relative z-10 -mx-5 -mt-5 mb-4 aspect-[5/2] w-auto overflow-hidden rounded-t-xl bg-soft">
          <SmartImage
            src={deal.iconUrl}
            alt=""
            className="h-full w-full"
            imgClassName="h-full w-full object-cover"
            spinnerSize={16}
          />
        </div>
      )}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {deal.type === "bank" && <DealOrganizationLogos deal={deal} />}
            <span className="text-[11px] font-semibold text-muted">
              <DealIssuer deal={deal} bankLogoUrl={bankLogoUrl} />
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] ${
                expired ? "text-red-600 dark:text-red-300" : "text-muted"
              }`}
            >
              <CalendarDays size={12} />
              {deadlineText(deal)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-ink">{deal.title}</h2>
            <DealRegistrationBadge deal={deal} />
          </div>
        </div>
      </div>
      <div className="relative z-10 mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={12} />
          {activityRegionText(deal)}
        </span>
        {deal.type !== "bank" && (
          <span>发卡地：{shortIssuanceText(deal.cardIssuanceRegions)}</span>
        )}
        <span>{cardTypeText(deal)}</span>
      </div>
      <div className="relative z-10 mt-1 flex items-center justify-end gap-1">
        <button
          type="button"
          className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-accent/10 hover:text-accent-ink"
          onClick={(event) => {
            event.stopPropagation();
            void shareDeal(deal);
          }}
          aria-label="分享活动"
        >
          <Share2 size={15} />
        </button>
        {deal.url && (
          <a
            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-accent/10 hover:text-accent-ink"
            href={deal.url}
            target="_blank"
            rel="noreferrer"
            aria-label="打开活动页面"
            onClick={(event) => event.stopPropagation()}
          >
            <ExternalLink size={15} />
          </a>
        )}
        {authenticated && (
          <button
            type="button"
            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-accent/10 hover:text-accent-ink"
            onClick={(event) => {
              event.stopPropagation();
              onEdit();
            }}
            aria-label="编辑活动"
          >
            <Pencil size={15} />
          </button>
        )}
      </div>
    </article>
  );
}

function DealDetail({
  deal,
  bankLogoUrl,
  authenticated,
  onEdit,
}: {
  deal: Deal;
  bankLogoUrl: string;
  authenticated: boolean;
  onEdit: () => void;
}) {
  const expired = isPastDeadline(deal.deadline);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a className="quiet-button w-fit" href="/deals">
          <ArrowLeft size={16} />
          返回活动列表
        </a>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="quiet-button min-h-9 px-2.5 text-xs"
            onClick={() => void shareDeal(deal)}
          >
            <Share2 size={14} />
            分享
          </button>
          {authenticated && (
            <button
              type="button"
              className="quiet-button min-h-9 px-2.5 text-xs"
              onClick={onEdit}
            >
              <Pencil size={14} />
              修改
            </button>
          )}
        </div>
      </div>
      <article className="panel p-6 sm:p-8">
        {deal.iconUrl && (
          <div className="-mx-6 -mt-6 mb-5 aspect-[5/2] w-auto overflow-hidden rounded-t-xl bg-soft sm:-mx-8 sm:-mt-8">
            <SmartImage
              src={deal.iconUrl}
              alt=""
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
              spinnerSize={18}
            />
          </div>
        )}
        <div className="flex items-start gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-accent/10 px-3 py-1 text-xs font-bold text-accent-ink">
                {DEAL_TYPE_LABELS[deal.type]}
              </span>
              {deal.type === "bank" && <DealOrganizationLogos deal={deal} />}
              <span className="text-sm font-semibold text-muted">
                <DealIssuer deal={deal} bankLogoUrl={bankLogoUrl} />
              </span>
              <span
                className={`inline-flex items-center gap-1 text-sm ${
                  expired ? "text-red-600 dark:text-red-300" : "text-muted"
                }`}
              >
                <CalendarDays size={15} />
                {deadlineText(deal)}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-ink sm:text-3xl">
                {deal.title}
              </h1>
              <DealRegistrationBadge deal={deal} />
            </div>
            {deal.description && (
              <p className="mt-4 whitespace-pre-line text-sm leading-7 text-muted">
                {deal.description}
              </p>
            )}
          </div>
        </div>
        <dl className="mt-6 grid gap-3 border-t border-line pt-5 text-sm sm:grid-cols-2">
          {deal.type === "organization" && (
            <Info
              label="适用发行地区"
              value={regionLabels(deal.cardIssuanceRegions)}
            />
          )}
          <Info label="活动地区" value={activityRegionText(deal)} />
          <Info label="卡类别" value={cardTypeText(deal)} />
        </dl>
        {deal.url && (
          <a
            className="primary-button mt-6 w-fit"
            href={deal.url}
            target="_blank"
            rel="noreferrer"
          >
            前往活动页面
            <ExternalLink size={16} />
          </a>
        )}
      </article>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-soft px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-semibold text-ink">{value || "不限"}</dd>
    </div>
  );
}

function RegionChecks({
  values,
  onChange,
  maxHeight = "",
}: {
  values: string[];
  onChange: (values: string[]) => void;
  maxHeight?: string;
}) {
  const toggle = (value: string) => {
    onChange(
      values.includes(value)
        ? values.filter((item) => item !== value)
        : [...values, value],
    );
  };
  return (
    <div
      className={`grid grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto pr-1 text-sm sm:grid-cols-3 ${
        maxHeight || ""
      }`}
    >
      {DEAL_REGIONS.map((region) => (
        <label
          key={region.value}
          className="flex cursor-pointer items-center gap-1.5"
        >
          <input
            type="checkbox"
            className="accent-[var(--color-accent)]"
            checked={values.includes(region.value)}
            onChange={() => toggle(region.value)}
          />
          <span>{region.label}</span>
        </label>
      ))}
    </div>
  );
}

function DealEditor({
  deal,
  banks,
  saving,
  error,
  onCancel,
  onDelete,
  onSubmit,
}: {
  deal: Deal | null;
  banks: BankOption[];
  saving: boolean;
  error: string;
  onCancel: () => void;
  onDelete?: () => void;
  onSubmit: (input: DealInput) => void;
}) {
  const [form, setForm] = useState<DealInput>(() =>
    deal
      ? {
          type: deal.type,
          title: deal.title,
          description: deal.description,
          registration: deal.registration || "required",
          deadline: deal.deadline,
          cardIssuanceRegions: deal.cardIssuanceRegions,
          activityArea: deal.activityArea,
          activityRegions: deal.activityRegions,
          url: deal.url,
          iconUrl: deal.iconUrl || "",
          bank: deal.bank,
          bankName: deal.bankName,
          bankLogoUrl: deal.bankLogoUrl || "",
          organizations: deal.organizations,
          cardTypes: deal.cardTypes,
        }
      : emptyDealInput("organization"),
  );
  const [localError, setLocalError] = useState("");
  const [bankRegion, setBankRegion] = useState("CN");
  const [issuanceText, setIssuanceText] = useState(() =>
    (deal?.cardIssuanceRegions || [])
      .map((value) => DEAL_REGION_LABELS[value] || value)
      .join("、"),
  );

  useEffect(() => {
    if (form.type !== "bank" || !form.bank) return;
    const match = banks.find((bank) => bank.value === form.bank);
    if (match) setBankRegion(match.regionKey);
  }, [banks, form.type, form.bank]);

  useEffect(() => {
    if (form.type !== "bank" || form.bankLogoUrl || !form.bank) return;
    const match = banks.find((bank) => bank.value === form.bank);
    if (match?.logoUrl)
      setForm((current) => ({ ...current, bankLogoUrl: match.logoUrl }));
  }, [banks, form.type, form.bank, form.bankLogoUrl]);

  const regions = useMemo(() => bankRegionOptions(banks), [banks]);
  const bankList = useMemo(() => {
    const entries = banks
      .filter((bank) => bank.regionKey === bankRegion)
      .sort((a, b) => {
        const groupDiff = bankGroup(a.tag) - bankGroup(b.tag);
        if (groupDiff) return groupDiff;
        if (bankGroup(a.tag) === 3) {
          return (
            a.province.localeCompare(b.province, "zh-CN") ||
            a.label.localeCompare(b.label, "zh-CN")
          );
        }
        return a.label.localeCompare(b.label, "zh-CN");
      });
    if (form.bank && !entries.some((entry) => entry.value === form.bank)) {
      entries.unshift({
        value: form.bank,
        label: form.bankName || form.bank,
        selectLabel: form.bankName || form.bank,
        tag: "",
        regionKey: bankRegion,
        regionLabel: "",
        issuanceRegion: form.cardIssuanceRegions[0] || "",
        province: "",
        logoUrl: form.bankLogoUrl,
      });
    }
    return entries;
  }, [
    banks,
    bankRegion,
    form.bank,
    form.bankName,
    form.bankLogoUrl,
    form.cardIssuanceRegions,
  ]);

  const update = <K extends keyof DealInput>(key: K, value: DealInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const changeType = (type: DealType) => {
    setForm((current) => {
      if (type === "bank") {
        const match = banks.find((bank) => bank.value === current.bank);
        return {
          ...current,
          type,
          cardIssuanceRegions: match
            ? [match.issuanceRegion]
            : current.cardIssuanceRegions,
          bankLogoUrl: match?.logoUrl || current.bankLogoUrl,
        };
      }
      return {
        ...current,
        type,
        bank: "",
        bankName: "",
        bankLogoUrl: "",
        cardIssuanceRegions: issuanceText.trim()
          ? [issuanceText.trim()]
          : [],
      };
    });
  };

  const changeBankRegion = (region: string) => {
    setBankRegion(region);
    const selected = banks.find((bank) => bank.value === form.bank);
    if (selected && selected.regionKey !== region) {
      setForm((current) => ({
        ...current,
        bank: "",
        bankName: "",
        cardIssuanceRegions: [],
      }));
    }
  };

  const selectBank = (value: string) => {
    const selected = banks.find((bank) => bank.value === value);
    setForm((current) => ({
      ...current,
      bank: value,
      bankName: selected?.label || "",
      bankLogoUrl: selected?.logoUrl || "",
      cardIssuanceRegions: selected ? [selected.issuanceRegion] : [],
    }));
  };

  const toggleIn = (key: "cardTypes" | "organizations", value: string) => {
    setForm((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((item) => item !== value)
        : [...current[key], value],
    }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) return setLocalError("请填写活动标题。");
    if (!form.deadline) return setLocalError("请选择截止日期。");
    if (form.type === "organization" && form.organizations.length < 1)
      return setLocalError("请至少选择一个卡组织。");
    if (form.type === "bank" && (!form.bank || !form.bankName))
      return setLocalError("请选择银行。");
    if (form.activityArea === "specific" && !form.activityRegions.length)
      return setLocalError("目的地活动至少选择一个地区。");
    if (
      form.url.trim() &&
      !/^https?:\/\//i.test(form.url.trim()) &&
      !form.url.trim().startsWith("/")
    )
      return setLocalError("跳转地址需要是 http(s) 链接或站内路径。");
    if (form.iconUrl.trim() && !/^https?:\/\//i.test(form.iconUrl.trim()))
      return setLocalError("活动图标需要是 http(s) 外站图片地址。");
    setLocalError("");
    const selectedBank =
      form.type === "bank"
        ? banks.find((bank) => bank.value === form.bank)
        : undefined;
    onSubmit({
      ...form,
      title,
      description: form.description.trim(),
      url: form.url.trim(),
      iconUrl: form.iconUrl.trim(),
      cardIssuanceRegions:
        form.type === "bank" && selectedBank
          ? [selectedBank.issuanceRegion]
          : form.cardIssuanceRegions,
      activityRegions:
        form.activityArea === "specific" ? form.activityRegions : [],
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={deal ? "编辑活动" : "新增活动"}
    >
      <form
        className="modal-panel max-h-[94dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 shadow-panel sm:rounded-2xl sm:p-5"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-ink">
              {deal ? "编辑活动" : "新增活动"}
            </h2>
            <p className="mt-1 text-sm text-muted">活动按截止日期展示。</p>
          </div>
          <button
            type="button"
            className="icon-button shrink-0"
            onClick={onCancel}
            aria-label="关闭"
          >
            ×
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <section className="grid content-start gap-3">
            <div>
              <span className="text-sm font-semibold">活动类型</span>
              <SegmentedControl<DealType>
                label="活动类型"
                value={form.type}
                onChange={changeType}
                options={[
                  { value: "organization", label: "卡组织活动" },
                  { value: "bank", label: "银行活动" },
                ]}
                className="mt-2 w-full"
              />
            </div>

            <div>
              <span className="text-sm font-semibold">登记要求</span>
              <SegmentedControl<DealRegistration>
                label="登记要求"
                value={form.registration}
                onChange={(value) => update("registration", value)}
                options={[
                  { value: "required", label: "需登记" },
                  { value: "not_required", label: "无需登记" },
                ]}
                className="mt-2 w-full"
              />
            </div>

            <label className="block text-sm font-semibold">
              活动标题
              <input
                className="control mt-1.5"
                value={form.title}
                onChange={(event) => update("title", event.target.value)}
                maxLength={120}
                placeholder="例如：境外消费返现 5%"
              />
            </label>

            <label className="block text-sm font-semibold">
              截止日期
              <input
                type="date"
                className="control mt-1.5"
                value={form.deadline}
                onChange={(event) => update("deadline", event.target.value)}
              />
            </label>

            {form.type === "organization" ? (
              <div>
                <span className="text-sm font-semibold">卡组织</span>
                <p className="mt-0.5 text-xs text-muted">
                  可同时选择多个卡组织
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  {DEAL_ORGANIZATIONS.map((item) => (
                    <label
                      key={item}
                      className="flex cursor-pointer items-center gap-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={form.organizations.includes(item)}
                        onChange={() => toggleIn("organizations", item)}
                      />
                      {item}
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                <label className="block text-sm font-semibold">
                  银行地区
                  <select
                    className="control mt-1.5"
                    value={bankRegion}
                    onChange={(event) => changeBankRegion(event.target.value)}
                  >
                    {regions.map((region) => (
                      <option key={region.value} value={region.value}>
                        {region.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-semibold">
                  银行
                  <select
                    className="control mt-1.5"
                    value={form.bank}
                    onChange={(event) => selectBank(event.target.value)}
                  >
                    <option value="">请选择银行</option>
                    {bankList.map((bank) => (
                      <option key={bank.value} value={bank.value}>
                        {bank.selectLabel}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="text-sm font-semibold">
              活动 Banner 图片 URL
              <input
                className="control mt-1.5"
                value={form.iconUrl}
                onChange={(event) => update("iconUrl", event.target.value)}
                placeholder="https://example.com/banner.png"
                aria-label="活动 Banner 图片 URL"
              />
              {form.iconUrl && (
                <div className="mt-2 aspect-[5/2] w-full max-w-md overflow-hidden rounded-lg border border-line bg-soft">
                  <SmartImage
                    src={form.iconUrl}
                    alt=""
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                    spinnerSize={16}
                  />
                </div>
              )}
              <p className="mt-1 text-xs font-normal text-muted">
                外站横版图片地址，建议比例 5:2。
              </p>
            </div>
          </section>

          <section className="grid content-start gap-3">
            {form.type === "bank" && (
              <div>
                <span className="text-sm font-semibold">指定卡组织</span>
                <p className="mt-0.5 text-xs text-muted">不选表示不限卡组织</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  {DEAL_ORGANIZATIONS.map((item) => (
                    <label
                      key={item}
                      className="flex cursor-pointer items-center gap-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={form.organizations.includes(item)}
                        onChange={() => toggleIn("organizations", item)}
                      />
                      {item}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <span className="text-sm font-semibold">卡类别</span>
              <p className="mt-0.5 text-xs text-muted">不选表示全部卡类别</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {DEAL_CARD_TYPES.map((type) => (
                  <label
                    key={type}
                    className="flex cursor-pointer items-center gap-1.5"
                  >
                    <input
                      type="checkbox"
                      checked={form.cardTypes.includes(type)}
                      onChange={() => toggleIn("cardTypes", type)}
                    />
                    {DEAL_CARD_TYPE_LABELS[type] || type}
                  </label>
                ))}
              </div>
            </div>

            {form.type === "organization" && (
              <div>
                <span className="text-sm font-semibold">适用卡的发行地区</span>
                <input
                  className="control mt-1.5"
                  value={issuanceText}
                  onChange={(event) => {
                    const value = event.target.value;
                    setIssuanceText(value);
                    update(
                      "cardIssuanceRegions",
                      value.trim() ? [value.trim()] : [],
                    );
                  }}
                  placeholder="例如：中国大陆、香港及澳门发行"
                  aria-label="适用卡的发行地区"
                />
                <p className="mt-1 text-xs font-normal text-muted">
                  纯文本，可自由填写；留空表示全部地区。
                </p>
              </div>
            )}

            <div>
              <span className="text-sm font-semibold">活动地区</span>
              <SegmentedControl<ActivityArea>
                label="活动地区"
                value={form.activityArea}
                onChange={(value) => update("activityArea", value)}
                options={[
                  { value: "domestic", label: "本土" },
                  { value: "overseas", label: "境外" },
                  { value: "specific", label: "目的地" },
                ]}
                className="mt-2 w-full"
              />
              {form.activityArea === "specific" && (
                <div className="mt-3">
                  <RegionChecks
                    values={form.activityRegions}
                    onChange={(values) => update("activityRegions", values)}
                    maxHeight="max-h-40"
                  />
                </div>
              )}
            </div>

            <label className="block text-sm font-semibold">
              活动跳转地址
              <input
                className="control mt-1"
                value={form.url}
                onChange={(event) => update("url", event.target.value)}
                placeholder="https://… 或 /docs/…"
              />
            </label>

            <label className="block text-sm font-semibold">
              活动描述
              <textarea
                className="control mt-1 min-h-24 py-2"
                value={form.description}
                onChange={(event) => update("description", event.target.value)}
                maxLength={5000}
                placeholder="活动细则、适用条件等"
              />
            </label>
          </section>
        </div>

        {(localError || error) && (
          <p className="mt-4 text-sm text-red-600 dark:text-red-300">
            {localError || error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          {deal && onDelete && (
            <button
              type="button"
              className="quiet-button mr-auto text-red-600 dark:text-red-300"
              onClick={onDelete}
            >
              <Trash2 size={15} />
              删除活动
            </button>
          )}
          <button type="button" className="quiet-button" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "保存中" : "保存活动"}
          </button>
        </div>
      </form>
    </div>
  );
}
