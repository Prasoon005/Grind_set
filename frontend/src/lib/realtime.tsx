"use client";

/**
 * Live nudges: the server says "chat"/"duel"/... and we refetch over the normal API.
 * Screens also poll slowly, so everything still works if the socket can't connect.
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSWRConfig } from "swr";
import { WS_URL, getAccessToken, refreshSession } from "./api";
import { useAuth } from "./auth";

const SOCIAL_KEYS = /\/(social|friends|chat|shares|duels|leagues|rooms|notifications)/;

/** Which area you're in, from a fixed list (friends see it only if you allow it). */
const area = (path: string) =>
  path.startsWith("/editor") ? "editor" : path.startsWith("/revise") ? "revise" : path.startsWith("/practice") ? "practice" : path.startsWith("/rooms") ? "rooms" : path.startsWith("/topics") || path.startsWith("/problems") ? "browse" : "online";

export function useRealtime() {
  const { status } = useAuth();
  const { mutate } = useSWRConfig();
  const pathname = usePathname();
  const here = useRef(pathname);
  const live = useRef<WebSocket | null>(null);
  useEffect(() => {
    here.current = pathname;
    if (live.current?.readyState === WebSocket.OPEN) live.current.send(`at:${area(pathname)}`);
  }, [pathname]);

  useEffect(() => {
    const url = WS_URL;
    if (status !== "authenticated" || !url) return; // without a socket, polling keeps things fresh
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let ping: ReturnType<typeof setInterval>;
    let delay = 2000;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(url);
      live.current = socket;
      socket.onopen = () => {
        socket?.send(getAccessToken() ?? "");
        ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send("ping"), 30_000);
      };
      socket.onmessage = (e) => {
        delay = 2000;
        if (String(e.data).includes('"ready"')) socket?.send(`at:${area(here.current)}`);
        // Code updates arrive often: refresh only the shared editor for those.
        const keys = String(e.data).includes('"code"') ? /\/rooms\/[^/]+\/code\// : SOCIAL_KEYS;
        void mutate((key) => typeof key === "string" && keys.test(key));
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
