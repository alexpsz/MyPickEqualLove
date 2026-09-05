"use client";

import { useEffect, useState } from "react";
import { useShell } from "@/i18n/shell/shell-context";

const TEXT = {
  en: {
    install: "Install Atlas",
    manual:
      "On iPhone/iPad, open in Safari, tap Share, then Add to Home Screen. Other browsers: use the browser’s Install app menu if available.",
    ready:
      "Basic pages ready offline. Only visited event details are saved (up to 60); updates clear saved details. New imports require internet.",
    offline:
      "Offline · Saved Journey and Memory remain available. New imports require internet.",
    update: "Update Atlas",
    error:
      "Offline preparation unavailable. Reconnect and reload to try again.",
    preparing: "Preparing basic pages for offline use…",
  },
  "zh-CN": {
    install: "安装 Atlas",
    manual:
      "iPhone/iPad：用 Safari 打开，点分享，再选添加到主屏幕。其他浏览器可使用菜单中的安装应用（若支持）。",
    ready:
      "基础页面已可离线使用。仅保存已访问详情（最多60页）；更新会清除详情缓存。新导入需要联网。",
    offline: "离线 · 已保存的 Journey 与 Memory 仍可使用。新导入需要联网。",
    update: "更新 Atlas",
    error: "离线准备未完成，请联网并刷新重试。",
    preparing: "正在准备离线基础页面…",
  },
  ja: {
    install: "Atlas をインストール",
    manual:
      "iPhone/iPad：Safari で開き、共有からホーム画面に追加。他のブラウザでは対応するインストールメニューをご利用ください。",
    ready:
      "基本ページはオフライン対応。訪問済み詳細のみ最大60件保存し、更新時に削除します。新規インポートには接続が必要です。",
    offline:
      "オフライン · 保存済み Journey と Memory は利用できます。新規インポートには接続が必要です。",
    update: "Atlas を更新",
    error: "オフライン準備ができません。接続後に再読み込みしてください。",
    preparing: "オフライン用の基本ページを準備中…",
  },
  ko: {
    install: "Atlas 설치",
    manual:
      "iPhone/iPad: Safari에서 열고 공유 → 홈 화면에 추가를 선택하세요. 다른 브라우저는 지원되는 앱 설치 메뉴를 이용하세요.",
    ready:
      "기본 페이지를 오프라인으로 사용할 수 있습니다. 방문한 상세만 최대 60개 저장하며 업데이트 시 삭제됩니다. 새 가져오기는 인터넷이 필요합니다.",
    offline:
      "오프라인 · 저장된 Journey와 Memory는 사용 가능합니다. 새 가져오기는 인터넷이 필요합니다.",
    update: "Atlas 업데이트",
    error: "오프라인 준비에 실패했습니다. 연결 후 새로고침하세요.",
    preparing: "오프라인 기본 페이지 준비 중…",
  },
};
interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: string }>;
}

export function AtlasInstall() {
  const { locale } = useShell();
  const text = TEXT[locale];
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [status, setStatus] = useState("preparing");
  const [offline, setOffline] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    const onNetwork = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) void registration?.update().catch(() => {});
    };
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    const onController = () => {
      if (active) setStatus("ready");
    };
    const watch = (reg: ServiceWorkerRegistration) => {
      if (!active) return;
      registration = reg;
      if (reg.waiting) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        worker?.addEventListener("statechange", () => {
          if (!active) return;
          if (
            worker.state === "installed" &&
            navigator.serviceWorker.controller
          )
            setWaiting(reg.waiting);
          if (worker.state === "redundant") setStatus("error");
        });
      });
      void navigator.serviceWorker.ready.then(() => {
        if (active) setStatus("ready");
      });
    };
    const initial = window.setTimeout(() => {
      onNetwork();
      setInstalled(
        window.matchMedia("(display-mode: standalone)").matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
      if (
        !("serviceWorker" in navigator) ||
        process.env.NODE_ENV !== "production"
      )
        setStatus("error");
    }, 0);
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        onController,
      );
      void navigator.serviceWorker
        .register("/atlas-sw.js", { scope: "/", updateViaCache: "none" })
        .then(watch)
        .catch(() => {
          if (active) setStatus("error");
        });
    }
    return () => {
      active = false;
      window.clearTimeout(initial);
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      navigator.serviceWorker?.removeEventListener(
        "controllerchange",
        onController,
      );
    };
  }, []);
  return (
    <div
      style={{
        maxWidth: "42rem",
        padding: "1rem",
        margin: "auto",
        fontSize: "0.85rem",
      }}
    >
      <p role="status">
        {offline
          ? text.offline
          : status === "ready"
            ? text.ready
            : status === "error"
              ? text.error
              : text.preparing}
      </p>
      {!installed && (
        <details>
          <summary>{text.install}</summary>
          <p>{text.manual}</p>
          {prompt && (
            <button
              type="button"
              onClick={async () => {
                await prompt.prompt();
                setPrompt(null);
              }}
            >
              {text.install}
            </button>
          )}
        </details>
      )}
      {waiting && (
        <button
          type="button"
          onClick={() => {
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              () => window.location.reload(),
              { once: true },
            );
            waiting.postMessage("ATLAS_UPDATE");
          }}
        >
          {text.update}
        </button>
      )}
    </div>
  );
}
