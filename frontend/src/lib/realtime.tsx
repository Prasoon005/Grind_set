"use client";

/**
 * Live nudges: the server says "chat"/"duel"/... and we refetch over the normal API.
 * Screens also poll slowly, so everything still works if the socket can't connect.
 */
import { useEffect } from "react";
import { useSWRConfig } from "swr";
import { API_URL, getAccessToken, refreshSession } from "./api";
import { useAuth } from "./auth";

const SOCIAL_KEYS = /\/(social|friends|chat|shares|duels|leagues)/;

export function useRealtime() {
  const { status } = useAuth();
  const { mutate } = useSWRConfig();

  useEffect(() => {
    if (status !== "authenticated") return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let ping: ReturnType<typeof setInterval>;
    let delay = 2000;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(`${API_URL.replace(/^http/, "ws")}/ws`);
      socket.onopen = () => {
        socket?.send(getAccessToken() ?? "");
        ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send("ping"), 30_000);
      };
      socket.onmessage = () => {
        delay = 2000;
        void mutate((key) => typeof key === "string" && SOCIAL_KEYS.test(key), undefined, { revalidate: true });
      };
      socket.onclose = (e) => {
        clearInterval(ping);
        if (closed) return;
        retry = setTimeout(async () => {
          if (e.code === 4401) await refreshSession(); // expired token
          connect();
        }, delay);
        delay = Math.min(delay * 2, 60_000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket?.close();
    };
  }, [status, mutate]);
}
