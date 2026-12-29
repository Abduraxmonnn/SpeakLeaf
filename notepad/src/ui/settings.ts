import { useCallback, useState } from "react";

// Small choices kept in this browser. Storage can be refused in private windows; the choice then lasts for the visit.
export function useSetting(key: string, fallback: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const change = useCallback(
    (next: string) => {
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Kept for this visit only.
      }
    },
    [key],
  );
  return [value, change];
}
