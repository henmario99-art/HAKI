import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { localDate } from "./model";

/** Today's date, kept current: it changes right after midnight and whenever
 * the app (or the browser tab) comes back to the front. */
export function useToday() {
  const [today, setToday] = useState(localDate);
  useEffect(() => {
    const check = () => setToday(localDate());
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const timer = setTimeout(check, midnight.getTime() - now.getTime());
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") check();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [today]);
  return today;
}

/** A day a screen shows (the week it opens on, or the selected day). It
 * starts at today and keeps following it after midnight, until the owner
 * picks another day: then it stays where they put it. */
export function useDayState(start: "today" | "none" = "today") {
  const today = useToday();
  const [value, setValue] = useState(start === "today" ? today : "");
  const [seen, setSeen] = useState(today);
  if (seen !== today) {
    setSeen(today);
    if (value === seen) setValue(today);
  }
  return [value, setValue] as const;
}
