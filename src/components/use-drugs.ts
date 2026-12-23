"use client";

import { useCallback, useEffect, useState } from "react";
import { decodeDataset, type Drug } from "@/domain/dataset";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; drugs: Drug[] };

/** 薬価データを取得する。 */
export function useDrugs(url: string): State & { retry: () => void } {
  const [state, setState] = useState<State>({ status: "loading" });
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
      .then((json) => setState({ status: "ready", drugs: decodeDataset(json).drugs }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [url, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
