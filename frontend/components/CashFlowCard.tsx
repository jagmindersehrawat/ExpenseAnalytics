"use client";

import { CashFlowResponse, formatCurrency, formatMonth } from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid,
} from "recharts";

interface Props {
  data: CashFlowResponse;
}

export default function CashFlowCard({ data }: Props) {
  // Reverse so latest month is on the left
  const months = [...data.months].reverse();

  const chartData = months.map((m) => ({
    month: formatMonth(m.month),
    "Cash In": m.cash_in,
    "Cash Out": m.cash_out,
  }));

  return (
    <div className="space-y-4">
      {/* Chart */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Monthly Cash Flow</h3>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 9, fill: "#94a3b8" }}
                axisLine={{ stroke: "#334155" }}
                interval={0}
                angle={-35}
                textAnchor="end"
                height={40}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "#94a3b8" }}
                tickFormatter={(v) => formatCurrency(v)}
                axisLine={{ stroke: "#334155" }}
                width={55}
              />
              <Tooltip
                contentStyle={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#0f172a",
                }}
                itemStyle={{ color: "#0f172a" }}
                formatter={(value: number) => [`₹${value.toLocaleString("en-IN")}`, undefined]}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar dataKey="Cash In" fill="#22c55e" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Cash Out" fill="#ef4444" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <StatsBox title="Cash In" stats={data.summary.cash_in} color="text-green-400" />
        <StatsBox title="Cash Out" stats={data.summary.cash_out} color="text-red-400" />
      </div>

      {/* Monthly Table — latest first */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Monthly Breakdown</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-700">
                <th className="text-left py-2">Month</th>
                <th className="text-right py-2">In</th>
                <th className="text-right py-2">Out</th>
                <th className="text-right py-2">Net</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-b border-slate-700/50">
                  <td className="py-2 text-slate-300">{formatMonth(m.month)}</td>
                  <td className="py-2 text-right text-green-400">
                    {formatCurrency(m.cash_in)}
                  </td>
                  <td className="py-2 text-right text-red-400">
                    {formatCurrency(m.cash_out)}
                  </td>
                  <td
                    className={`py-2 text-right font-medium ${
                      m.net_flow >= 0 ? "text-green-400" : "text-red-400"
                    }`}
                  >
                    {m.net_flow >= 0 ? "+" : ""}
                    {formatCurrency(m.net_flow)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatsBox({
  title,
  stats,
  color,
}: {
  title: string;
  stats: { max: number; min: number; average: number; most_occurred: number };
  color: string;
}) {
  if (!stats) return null;
  return (
    <div className="bg-slate-800 rounded-xl p-3">
      <h4 className={`text-xs font-medium ${color} mb-2`}>{title}</h4>
      <div className="space-y-1.5">
        {[
          { label: "Max", value: stats.max },
          { label: "Min", value: stats.min },
          { label: "Average", value: stats.average },
          { label: "Most Occurred", value: stats.most_occurred },
        ].map((s) => (
          <div key={s.label} className="flex justify-between text-[11px]">
            <span className="text-slate-500">{s.label}</span>
            <span className="text-slate-300">{formatCurrency(s.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
