// App icons: extracted once by Rust (256 px PNG), then cached for the session.
import { useEffect, useState } from "react";
import { fileUrl, ipc } from "./ipc";

const cache = new Map<string, Promise<string | null>>();

export function iconUrl(source: string): Promise<string | null> {
  let p = cache.get(source);
  if (!p) {
    p = ipc.icon(source).then(fileUrl).catch(() => null);
    cache.set(source, p);
  }
  return p;
}

export function useIcon(source: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (source) iconUrl(source).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [source]);
  return url;
}
