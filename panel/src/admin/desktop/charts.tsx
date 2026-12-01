import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { T } from "../ui";
import { useDesk } from "./desk";

/** How tall the bars are. */
const HEIGHT = 190;
/** The ring: its diameter and its width. */
const RING = { size: 150, thickness: 18 };

/** Daily bars for the period, with the previous period as a ghost bar behind
 * each one. Hovering a day shows its exact figures. */
export function DayBars({
  data,
  format,
}: {
  data: { label: string; detail: string; value: number; compare?: number }[];
  format: (value: number) => string;
}) {
  const d = useDesk();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((p) => Math.max(p.value, p.compare ?? 0)));
  const every = data.length > 16 ? Math.ceil(data.length / 10) : 1;
  const focus = active ?? data.reduce((best, p, i) => (p.value > data[best].value ? i : best), 0);
  const point = data[focus];
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, minHeight: 22 }}>
        {point && (
          <>
            <T size={13} weight="700">{point.detail}</T>
            <T size={13} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{format(point.value)}</T>
            {point.compare !== undefined && (
              <T size={12} color={d.muted} style={{ fontVariant: ["tabular-nums"] }}>antes {format(point.compare)}</T>
            )}
          </>
        )}
      </View>
      <View style={{ height: HEIGHT, flexDirection: "row", alignItems: "flex-end", gap: data.length > 20 ? 3 : 8 }}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <View key={f} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: HEIGHT * f, borderTopWidth: 1, borderStyle: "dashed", borderColor: d.line }} />
        ))}
        {data.map((p, i) => {
          const on = i === focus;
          return (
            <Pressable
              key={`${p.label}-${i}`}
              accessibilityLabel={`${p.detail}: ${format(p.value)}`}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              onPress={() => setActive(i)}
              style={{ flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center" }}
            >
              <View style={{ width: "100%", height: "100%", justifyContent: "flex-end", alignItems: "center" }}>
                {p.compare !== undefined && (
                  <View style={{ position: "absolute", bottom: 0, width: "100%", height: `${(p.compare / max) * 100}%`, borderRadius: 6, backgroundColor: d.selected }} />
                )}
                <View style={{ width: p.compare !== undefined ? "62%" : "100%", height: `${Math.max(p.value ? 2 : 0, (p.value / max) * 100)}%`, borderRadius: 6, backgroundColor: on ? d.strong : d.muted, opacity: on ? 1 : 0.55 }} />
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: data.length > 20 ? 3 : 8 }}>
        {data.map((p, i) => (
          <T key={`${p.label}-axis-${i}`} size={10} color={i === focus ? d.ink : d.muted} weight={i === focus ? "700" : "500"} style={{ flex: 1, textAlign: "center" }}>
            {i % every === 0 ? p.label : ""}
          </T>
        ))}
      </View>
    </View>
  );
}

/** A ring split into parts; the centre shows the headline figure. */
export function Donut({
  segments,
  center,
  caption,
}: {
  segments: { label: string; value: number; color: string }[];
  center: string;
  caption: string;
}) {
  const d = useDesk();
  const { size, thickness } = RING;
  const total = segments.reduce((n, s) => n + s.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={d.selected} strokeWidth={thickness} fill="none" />
        {total > 0 &&
          segments.map((segment) => {
            const length = (segment.value / total) * circumference;
            const dash = `${Math.max(0, length - (segments.length > 1 ? 2 : 0))} ${circumference}`;
            const element = (
              <Circle
                key={segment.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={segment.color}
                strokeWidth={thickness}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
                fill="none"
              />
            );
            offset += length;
            return element;
          })}
      </Svg>
      <T size={20} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{center}</T>
      <T size={11} color={d.muted}>{caption}</T>
    </View>
  );
}

/** Ranked horizontal bars (best first). */
export function RankBars({ rows, empty }: { rows: { label: string; value: number; display: string; note?: string }[]; empty: string }) {
  const d = useDesk();
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <T size={13} color={d.muted}>{empty}</T>;
  return (
    <View style={{ gap: 12 }}>
      {rows.map((row, i) => (
        <View key={row.label} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
            <T size={13} weight={i === 0 ? "700" : "500"} lines={1} style={{ flex: 1 }}>{row.label}</T>
            {row.note && <T size={12} color={d.muted}>{row.note}</T>}
            <T size={13} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{row.display}</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: d.selected, overflow: "hidden" }}>
            <View style={{ width: `${(row.value / max) * 100}%`, height: "100%", borderRadius: 4, backgroundColor: i === 0 ? d.strong : d.muted, opacity: i === 0 ? 1 : 0.6 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Legend dot + label + value, used under donuts. */
export function Legend({ items }: { items: { label: string; value: string; color: string }[] }) {
  const d = useDesk();
  return (
    <View style={{ gap: 8, flex: 1, minWidth: 140 }}>
      {items.map((item) => (
        <View key={item.label} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.color }} />
          <T size={13} color={d.muted} style={{ flex: 1 }}>{item.label}</T>
          <T size={13} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{item.value}</T>
        </View>
      ))}
    </View>
  );
}
