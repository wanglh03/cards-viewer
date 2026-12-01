import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Card } from "../lib/types";
import { CardArtwork } from "../components/CardTile";
import {
  CardImageViewer,
  cardImages,
} from "../components/CardImageViewer";
import { Shell } from "../components/Shell";
import { SmartImage } from "../components/SmartImage";
import { Loading, SearchField, SegmentedControl } from "../components/ui";
import {
  cardBinOverlays,
  cardRegionName,
  compareCards,
  formatBin,
  getIssuerValue,
  statusLabels,
  typeLabels,
} from "../lib/data";
import { LOCATION_CHANGE_EVENT } from "../lib/router";

const STACK_OFFSET = 64;

function walletCardUrl(card: Card) {
  const params = new URLSearchParams();
  params.set("issuer", getIssuerValue(card));
  params.set("card", card.name);
  return `/wallet?${params.toString()}`;
}

function cardFromLocation(cards: Card[]) {
  const params = new URLSearchParams(location.search);
  const name = params.get("card");
  if (!name) return null;
  const issuer = params.get("issuer");
  const target = issuer?.trim().toLocaleLowerCase("en-US");
  return (
    cards.find((card) => {
      if (card.name !== name) return false;
      if (!target) return true;
      return [card.issuer, card.bankEnglishName, card.bankKey, card.bankNativeName]
        .filter(Boolean)
        .some(
          (value) =>
            String(value).trim().toLocaleLowerCase("en-US") === target,
        );
    }) || null
  );
}

function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/[\s-]+/g, "");
}

function cardMatchesSearch(card: Card, query: string) {
  const haystack = normalizeSearch(
    [
      card.name,
      card.issuer,
      card.bankNativeName,
      card.bankEnglishName,
      card.bankParent,
      card.bankParentName,
      card.organization,
      card.tier,
      card.type,
      typeLabels[card.type],
      card.bin,
      card.binOverlay,
      ...(card.binOverlays || []),
      card.status,
      statusLabels[card.status || ""],
      card.region,
      card.province,
      card.branch,
      card.acquired,
      (card.currency || []).join(" "),
    ]
      .filter(Boolean)
      .join(" "),
  );
  return haystack.includes(normalizeSearch(query));
}

export function WalletPage({
  cards,
  loading,
}: {
  cards: Card[];
  loading: boolean;
}) {
  const [sort, setSort] = useState<"acquired" | "issuer" | "level">("acquired");
  const [showAllCards, setShowAllCards] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [active, setActive] = useState<Card | null>(null);
  const scrollY = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);

  // Jump back to the top of the wallet when a card detail opens, otherwise a
  // card picked far down the stack would show its detail far above the viewport.
  useEffect(() => {
    if (!active) return;
    const shell = shellRef.current;
    const top = shell
      ? Math.max(0, shell.getBoundingClientRect().top + window.scrollY - 80)
      : 0;
    window.scrollTo({ top, behavior: "instant" });
  }, [active]);

  const openCard = (card: Card) => {
    scrollY.current = window.scrollY;
    window.history.pushState(
      { walletCard: true },
      "",
      walletCardUrl(card),
    );
    setActive(card);
  };
  const closeCard = () => {
    if (window.history.state?.walletCard) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", "/wallet");
    setActive(null);
    window.requestAnimationFrame(() =>
      window.scrollTo({ top: scrollY.current, behavior: "instant" }),
    );
  };

  useEffect(() => {
    const syncFromUrl = () => {
      const next = cardFromLocation(cards);
      setActive(next);
      if (!next) {
        window.requestAnimationFrame(() =>
          window.scrollTo({ top: scrollY.current, behavior: "instant" }),
        );
      }
    };
    syncFromUrl();
    window.addEventListener(LOCATION_CHANGE_EVENT, syncFromUrl);
    return () => window.removeEventListener(LOCATION_CHANGE_EVENT, syncFromUrl);
  }, [cards]);

  const walletCards = useMemo(
    () =>
      cards
        .filter((card) => showAllCards || card.status?.toLowerCase() === "active")
        .sort((a, b) => compareCards(a, b, sort)),
    [cards, showAllCards, sort],
  );
  const groups = [
    {
      title: "银行卡",
      cards: walletCards.filter((card) => card.type !== "Transit"),
    },
    {
      title: "交通卡",
      cards: walletCards.filter((card) => card.type === "Transit"),
    },
  ].filter((group) => group.cards.length);
  const query = searchQuery.trim();
  const searchResults = useMemo(
    () =>
      query ? walletCards.filter((card) => cardMatchesSearch(card, query)) : [],
    [walletCards, query],
  );
  const visibleCount = query ? searchResults.length : walletCards.length;

  return (
    <Shell title="钱包">
      <div
        ref={shellRef}
        className="wallet-shell relative z-0 isolate mx-auto w-full max-w-[430px]"
      >
        {active ? (
          <WalletDetailView card={active} onBack={closeCard} />
        ) : (
          <>
            <header className="flex items-center justify-between">
              <div>
                <p className="mb-1 text-xs font-bold tracking-[0.08em] text-accent">
                  个人卡包
                </p>
                <h2 className="text-4xl font-bold leading-none text-ink">钱包</h2>
              </div>
              <span
                className="grid size-10 place-items-center rounded-full border border-line text-sm font-extrabold text-muted"
                aria-label={
                  query
                    ? `${visibleCount} 个搜索结果`
                    : `${showAllCards ? "全部" : "已激活"}卡片数量`
                }
              >
                {loading ? "-" : visibleCount}
              </span>
            </header>
            <div className="mt-[18px]">
              <SearchField
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="搜索卡片、发行方、BIN 或卡组织"
              />
            </div>
            <div className="grid gap-2">
              <SegmentedControl
                className="w-full"
                label="卡片范围"
                value={showAllCards ? "all" : "active"}
                onChange={(next) => setShowAllCards(next === "all")}
                options={[
                  { value: "active", label: "已激活" },
                  { value: "all", label: "全部" },
                ]}
              />
              <SegmentedControl
                className="w-full"
                label="排序方式"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "acquired", label: "按获得时间" },
                  { value: "issuer", label: "按发行方" },
                  { value: "level", label: "按等级" },
                ]}
              />
            </div>

            {loading ? (
              <div className="py-5">
                <Loading />
              </div>
            ) : query ? (
              searchResults.length ? (
                <>
                  <p className="mt-5 text-sm text-muted">
                    找到 {searchResults.length} 张卡片
                  </p>
                  <div className="mt-3 grid gap-2.5">
                    {searchResults.map((card, index) => (
                      <WalletSearchResult
                        key={card.id}
                        card={card}
                        eager={index < 3}
                        onOpen={() => openCard(card)}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <p className="py-5 text-sm text-muted">
                  没有找到匹配的卡片。
                  {!showAllCards && " 试试切换到“全部”。"}
                </p>
              )
            ) : groups.length ? (
              <div className="mt-7 grid gap-[52px]">
                {groups.map((group) => (
                  <section key={group.title}>
                    <h2 className="mb-3.5 text-sm font-bold text-muted">
                      {group.title}
                    </h2>
                    <div
                      className="relative w-full"
                      style={{
                        height: `${Math.max(250, 232 + (group.cards.length - 1) * STACK_OFFSET)}px`,
                      }}
                    >
                      {group.cards.map((card, index) => (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => openCard(card)}
                          aria-label={`查看${card.name}详情`}
                          className="wallet-card group absolute left-0 top-0 block aspect-[1.586] w-full overflow-hidden rounded-[18px] border-0 bg-soft text-left shadow-[0_16px_28px_rgba(42,37,29,0.18)] transition duration-200 hover:-translate-y-2 hover:scale-[1.015] focus-visible:z-50"
                          style={{
                            top: `${index * STACK_OFFSET}px`,
                            zIndex: index + 1,
                          }}
                        >
                          <CardArtwork
                            src={card.image || card.altImageUrl}
                            altSrc={card.altImageUrl}
                            fallbackSrc={card.altImageUrl || card.image}
                            alt={card.name}
                            eager={index === 0}
                          />
                          <span className="wallet-card-label group-hover:opacity-100">
                            {card.name} · {card.bankNativeName || card.issuer}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <p className="py-5 text-sm text-muted">
                暂无{showAllCards ? "卡片" : "已激活卡片"}。
              </p>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}

function WalletSearchResult({
  card,
  eager,
  onOpen,
}: {
  card: Card;
  eager: boolean;
  onOpen: () => void;
}) {
  const status = card.status || "inactive";
  const statusLabel = statusLabels[status] || "未激活";
  const length = card.length || (card.organization === "AMEX" ? "15" : "16");
  const overlays = cardBinOverlays(card);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`查看${card.name}详情`}
      className="panel flex w-full min-w-0 items-center gap-3 p-2.5 text-left transition hover:border-accent"
    >
      <span className="block w-[96px] shrink-0 overflow-hidden rounded-lg">
        <CardArtwork
          src={card.image || card.altImageUrl}
          altSrc={card.altImageUrl}
          fallbackSrc={card.altImageUrl || card.image}
          alt={card.name}
          eager={eager}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-bold text-ink">
            {card.name}
          </span>
          <span
            className={`shrink-0 text-[11px] font-bold ${
              status === "active"
                ? "text-green-700 dark:text-green-300"
                : "text-muted"
            }`}
          >
            {statusLabel}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {card.bankNativeName || card.issuer}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
          <span>
            {card.bin ? formatBin(card.bin) : "—"} · {length}位
          </span>
          {card.tier && <span>{card.tier}</span>}
          {card.organization && <span>{card.organization}</span>}
        </span>
        {(overlays.length || card.virtual) && (
          <span className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-bold">
            {overlays.map((overlay) => (
              <span
                key={overlay}
                className="text-[#9a6731] dark:text-[#e0b070]"
              >
                {overlay}
              </span>
            ))}
            {card.virtual && (
              <span className="text-blue-700 dark:text-blue-300">虚拟卡</span>
            )}
          </span>
        )}
      </span>
    </button>
  );
}

function WalletDetailView({ card, onBack }: { card: Card; onBack: () => void }) {
  const binOverlays = cardBinOverlays(card);
  const status = card.status || "inactive";
  const statusLabel = statusLabels[status] || "未激活";
  const [viewer, setViewer] = useState(false);
  const fields: [string, string][] = [
    ["卡组织", card.organization],
    ["等级", card.tier],
    ["类型", typeLabels[card.type] || card.type],
    ["地区", cardRegionName(card)],
    ["结算货币", card.currency.join(" / ")],
    ["取得时间", card.acquired || ""],
    ["开户行", card.branch || ""],
  ];
  return (
    <section className="detail-enter wallet-detail">
      <header className="flex items-center gap-3 text-sm font-bold text-muted">
        <button
          className="grid size-9 place-items-center rounded-full border border-line text-2xl leading-none text-ink transition hover:border-accent hover:text-accent-ink"
          onClick={onBack}
          aria-label="返回钱包"
        >
          <ArrowLeft size={18} />
        </button>
        <span>卡片详情</span>
      </header>
      <div className="mt-5">
        <figure className="m-0 overflow-hidden rounded-[18px] bg-soft shadow-[0_20px_36px_rgba(42,37,29,0.20)]">
          <button
            type="button"
            className="block w-full cursor-zoom-in"
            onClick={() => setViewer(true)}
            aria-label={`查看${card.name}大图`}
          >
            <CardArtwork
              src={card.image || card.altImageUrl}
              altSrc={card.altImageUrl}
              fallbackSrc={card.altImageUrl || card.image}
              alt={`${card.name} 卡面`}
              eager
            />
          </button>
        </figure>
        <div className="border-b border-line px-0.5 py-4">
          <div className="mb-1.5 grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 text-xs font-bold text-ink sm:text-sm">
            <span className="grid size-5 place-items-center">
              {card.bankLogoUrl && (
                <SmartImage
                  src={card.bankLogoUrl}
                  alt=""
                  className="size-5"
                  imgClassName="size-full object-contain"
                  spinnerSize={10}
                />
              )}
            </span>
            <span className="min-w-0 truncate">
              {card.bankNativeName || card.issuer}
            </span>
            {(card.bankTag === "rural" || card.bankTag === "village") &&
              (card.bankParentName || card.bankParent) && (
                <>
                  <span className="grid size-5 place-items-center">
                    {card.bankParentLogoUrl && (
                      <SmartImage
                        src={card.bankParentLogoUrl}
                        alt=""
                        className="size-4"
                        imgClassName="size-full object-contain"
                        spinnerSize={8}
                      />
                    )}
                  </span>
                  <span className="min-w-0 truncate text-[11px] font-semibold text-muted sm:text-xs">
                    {card.bankParentName || card.bankParent}
                  </span>
                </>
              )}
          </div>
          <h2 className="text-[clamp(1rem,3.2vw,1.25rem)] font-bold leading-[1.25] text-ink sm:text-[1.375rem]">
            {card.name}
          </h2>
          <p className="my-1.5 text-[13px] font-semibold leading-5 text-muted sm:text-sm">
            {card.bin ? formatBin(card.bin) : "-"} ·{" "}
            {card.length || (card.organization === "AMEX" ? "15" : "16")}位
          </p>
          <div className="flex flex-wrap gap-2 text-xs font-bold sm:text-sm">
            <span
              className={
                status === "active"
                  ? "text-green-700 dark:text-green-300"
                  : "text-muted"
              }
            >
              {statusLabel}
            </span>
            {binOverlays.map((overlay) => (
              <span
                key={overlay}
                className="text-[#9a6731] dark:text-[#e0b070]"
              >
                {overlay}
              </span>
            ))}
            {card.virtual && (
              <span className="text-blue-700 dark:text-blue-300">虚拟卡</span>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] items-center border-b border-line px-0.5 py-3">
          {fields
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="py-1 text-[13px] text-muted sm:text-sm">{label}</dt>
                <dd className="min-w-0 py-1 text-[13px] font-semibold text-ink sm:text-sm">
                  {label === "卡组织" && card.organizationIconUrl ? (
                    <SmartImage
                      src={card.organizationIconUrl}
                      alt={value}
                      className="h-8 w-16"
                      imgClassName="size-full object-contain object-left"
                      spinnerSize={12}
                    />
                  ) : (
                    value
                  )}
                </dd>
              </div>
            ))}
        </dl>
        {card.desc && <DetailSection title="描述" text={card.desc} />}
        {card.benefit && <DetailSection title="权益" text={card.benefit} />}
      </div>
      {viewer && (
        <CardImageViewer
          images={cardImages(card)}
          onClose={() => setViewer(false)}
        />
      )}
    </section>
  );
}

function DetailSection({ title, text }: { title: string; text: string }) {
  return (
    <section className="px-0.5 pt-4">
      <h3 className="mb-1.5 text-sm font-bold text-ink sm:text-[15px]">{title}</h3>
      <p className="whitespace-pre-line text-[13px] leading-[1.6] text-muted sm:text-sm sm:leading-[1.7]">
        {text}
      </p>
    </section>
  );
}
