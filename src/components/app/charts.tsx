"use client";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { money, type Locale } from "@/lib/format";

// Validated default categorical slots (dataviz reference palette, light mode).
export const SERIES = ["#257de0", "#f47230", "#00b894"];
const AXIS = { fontSize: 12, fill: "#6b7280" };
const GRID = "#eceef3";

type Loc = Pick<Locale, "locale" | "currency">;

function TooltipBox({ active, payload, label, fmt }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; fmt: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-foreground">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-muted-foreground">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="font-medium text-foreground tabular">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Collected vs invoiced per month: two series on one axis, legend + tooltip. */
export function RevenueChart({ data, loc, height = 280 }: { data: { month: string; collected: number; invoiced: number }[]; loc: Loc; height?: number }) {
  const fmt = (v: number) => money(v, loc, { compact: true });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="month" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={fmt} width={64} />
        <Tooltip cursor={{ fill: "rgba(37,125,224,0.06)" }} content={<TooltipBox fmt={(v) => money(v, loc)} />} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#374151" }} />
        <Bar name="Collected" dataKey="collected" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar name="Invoiced" dataKey="invoiced" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Single-series horizontal bars (magnitude): one hue, no legend. */
export function HBarChart({ data, valueLabel, height, format }: { data: { label: string; value: number }[]; valueLabel: string; height?: number; format?: "money" | "count"; loc?: Loc }) {
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(160, data.length * 34 + 20)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <YAxis type="category" dataKey="label" tick={{ ...AXIS, fill: "#374151" }} axisLine={false} tickLine={false} width={130} />
        <Tooltip cursor={{ fill: "rgba(37,125,224,0.06)" }} content={<TooltipBox fmt={(v) => v.toLocaleString()} />} />
        <Bar name={valueLabel} dataKey="value" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: "right", fontSize: 11, fill: "#374151" }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MoneyHBar({ data, loc, valueLabel }: { data: { label: string; value: number }[]; loc: Loc; valueLabel: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, data.length * 34 + 20)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => money(v, loc, { compact: true })} />
        <YAxis type="category" dataKey="label" tick={{ ...AXIS, fill: "#374151" }} axisLine={false} tickLine={false} width={130} />
        <Tooltip cursor={{ fill: "rgba(37,125,224,0.06)" }} content={<TooltipBox fmt={(v) => money(v, loc)} />} />
        <Bar name={valueLabel} dataKey="value" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** One line series over time with a crosshair tooltip. */
export function TrendLine({ data, valueLabel, height = 220 }: { data: { label: string; value: number }[]; valueLabel: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} width={36} />
        <Tooltip cursor={{ stroke: "#9ca3af", strokeDasharray: "3 3" }} content={<TooltipBox fmt={(v) => v.toLocaleString()} />} />
        <Line name={valueLabel} dataKey="value" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
