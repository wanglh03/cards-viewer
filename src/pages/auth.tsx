import { KeyRound, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { PageHeading, Shell } from "../components/Shell";
import { Loading } from "../components/ui";

const SESSION_URL = "/api/deals/session";

async function sessionRequest(init?: RequestInit) {
  const response = await fetch(SESSION_URL, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => ({}))) as {
    authenticated?: boolean;
    error?: string;
  };
  if (!response.ok) throw new Error(data.error || "请求失败，请稍后重试。");
  return data;
}

export function AuthPage() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    sessionRequest()
      .then((data) => setAuthenticated(Boolean(data.authenticated)))
      .catch(() => setAuthenticated(false))
      .finally(() => setChecking(false));
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setError("请输入 6 位数字 PIN。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await sessionRequest({
        method: "POST",
        body: JSON.stringify({ pin }),
      });
      const next = new URLSearchParams(location.search).get("next") || "";
      const target = /^\/deals(?:\/\d+)?$/.test(next) ? next : "/deals";
      history.pushState(null, "", target);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "PIN 验证失败。",
      );
    } finally {
      setSaving(false);
    }
  };

  const lock = async () => {
    try {
      await sessionRequest({ method: "DELETE" });
    } finally {
      setAuthenticated(false);
      setPin("");
    }
  };

  return (
    <Shell title="编辑验证">
      <PageHeading
        title="编辑验证"
        description="输入六位 PIN 解锁活动编辑权限。验证状态会保存在本设备一年。"
        action={
          <a className="quiet-button" href="/deals">
            返回活动列表
          </a>
        }
      />
      <div className="mx-auto w-full max-w-md">
        {checking ? (
          <Loading label="正在检查编辑权限" />
        ) : authenticated ? (
          <div className="panel p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent-ink">
                <KeyRound size={20} />
              </span>
              <div>
                <h2 className="text-lg font-bold text-ink">编辑权限已解锁</h2>
                <p className="mt-1 text-sm leading-6 text-muted">
                  当前设备可以新增、修改和删除活动，权限有效期一年。
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <a className="primary-button" href="/deals">
                前往活动管理
              </a>
              <button
                type="button"
                className="quiet-button"
                onClick={() => void lock()}
              >
                <LogOut size={15} />
                退出编辑
              </button>
            </div>
          </div>
        ) : (
          <form className="panel p-6" onSubmit={submit}>
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent-ink">
                <KeyRound size={20} />
              </span>
              <div>
                <h2 className="text-lg font-bold text-ink">输入编辑 PIN</h2>
                <p className="mt-1 text-sm leading-6 text-muted">
                  解锁后可编辑卡片活动。PIN 仅用于验证，不会保存在浏览器中。
                </p>
              </div>
            </div>
            <label className="mt-6 block text-sm font-semibold">
              六位 PIN
              <input
                autoFocus
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                className="control mt-2 text-center font-mono text-xl tracking-[0.35em]"
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="••••••"
                aria-label="六位 PIN"
              />
            </label>
            {error && (
              <p className="mt-2 text-sm text-red-600 dark:text-red-300">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="primary-button mt-5 w-full"
              disabled={saving || pin.length !== 6}
            >
              {saving ? "验证中" : "解锁编辑"}
            </button>
          </form>
        )}
      </div>
    </Shell>
  );
}
