"use client";

import { useCallback, useEffect, useState } from "react";

type State<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

/**
 * JSON を取得する。
 * decode は毎回同じ関数を渡すこと（コンポーネントの外で定義する）。中で作ると、描画のたびに取得し直してしまう。
 */
export function useRemoteData<T>(url: string, decode: (json: unknown) => T): State<T> & { retry: () => void } {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // 通信は「描画の結果、React の外と同期する」処理なので useEffect に書く。
  // 戻り値の後始末で通信を中止し、画面を離れたあとや再試行後に古い結果が届いても使わない。
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => setState({ status: "ready", data: decode(json) }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [url, decode, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
