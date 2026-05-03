"use client";

import { useState } from "react";
import { FreeCashFlowResponse, formatCurrency, formatMonth } from "@/lib/api";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";

interface Props {
  data: FreeCashFlowResponse;
}

export default function FreeCashFlowCard({ data }: Props) {
  // Reverse so latest month is first (left-most)
  const months = [...data.months].reverse();

  const [selectedMonth, setSelectedMonth] = useState(0);

  if (months.length === 0) {
    return (
      <div className="bg-slate-800 rounded-xl p-6 text-center">
        <p className="text-slate-400 text-sm">No data available</p>
      </div>
    );
  }

  const month = months[selectedMonth];

  // Chart: idle funds over months (latest on left)
  const idleChartData = months.map((m) => ({
    month: formatMonth(m.month),
    "On 7th": m.idle_funds["1_week"],
    "On 14th": m.idle_funds["2_weeks"],
    "On 21st": m.idle_funds["3_weeks"],
  }));

  return (
    <div className="space-y-4">
      {/* Explanation */}
      <div className="bg-blue-900/30 border border-blue-700/30 rounded-xl p-3">
        <p className="text-xs text-blue-300">
          💡 Idle funds = your account balance on the 7th, 14th, and 21st of each
          month. This cash could be deployed in liquid/short-term funds to earn
          returns instead of sitting idle.
        </p>
      </div>

      {/* Idle Funds Trend */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">
          Deployable Idle Funds Trend
        </h3>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={idleChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 10, fill: "#94a3b8" }}
                axisLine={{ stroke: "#334155" }}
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
              <Area type="monotone" dataKey="On 7th" stroke="#22c55e" fill="#22c55e20" strokeWidth={2} />
              <Area type="monotone" dataKey="On 14th" stroke="#3b82f6" fill="#3b82f620" strokeWidth={2} />
              <Area type="monotone" dataKey="On 21st" stroke="#a855f7" fill="#a855f720" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="flex justify-center gap-4 mt-2 text-[10px]">
          <span className="text-green-400">● On 7th</span>
          <span className="text-blue-400">● On 14th</span>
          <span className="text-purple-400">● On 21st</span>
        </div>
      </div>

      {/* Month Selector — latest first */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {months.map((m, i) => (
          <button
            key={m.month}
            onClick={() => setSelectedMonth(i)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              selectedMonth === i
                ? "bg-cyan-600 text-white"
                : "bg-slate-800 text-slate-400 border border-slate-600"
            }`}
          >
            {formatMonth(m.month)}
          </button>
        ))}
      </div>

      {/* Selected Month Detail */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">
          {formatMonth(month.month)} — Weekly Breakdown
        </h3>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-slate-700/50 rounded-lg p-2.5">
            <p className="text-[10px] text-slate-500">Min Balance</p>
            <p className="text-sm font-semibold text-white">
              {formatCurrency(month.min_balance)}
            </p>
          </div>
          <div className="bg-slate-700/50 rounded-lg p-2.5">
            <p className="text-[10px] text-slate-500">Avg Balance</p>
            <p className="text-sm font-semibold text-white">
              {formatCurrency(month.avg_balance)}
            </p>
          </div>
        </div>

        {/* Weekly table */}
        <table className="w-full text-xs mb-4">
          <thead>
            <tr className="text-slate-500 border-b border-slate-700">
              <th className="text-left py-1.5">Week</th>
              <th className="text-right py-1.5">In</th>
              <th className="text-right py-1.5">Out</th>
              <th className="text-right py-1.5">Balance</th>
            </tr>
          </thead>
          <tbody>
            {month.weekly_breakdown.map((w) => (
              <tr key={w.week} className="border-b border-slate-700/50">
                <td className="py-1.5 text-slate-300">Week {w.week}</td>
                <td className="py-1.5 text-right text-green-400">{formatCurrency(w.cash_in)}</td>
                <td className="py-1.5 text-right text-red-400">{formatCurrency(w.cash_out)}</td>
                <td className="py-1.5 text-right text-slate-300">{formatCurrency(w.end_balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Idle Funds & Earnings */}
        <div className="bg-gradient-to-r from-green-900/30 to-cyan-900/30 border border-green-700/20 rounded-lg p-3">
          <h4 className="text-xs font-medium text-green-300 mb-2">
            Deployable Funds & Potential Earnings
          </h4>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(["1_week", "2_weeks", "3_weeks"] as const).map((k) => {
              const labels = { "1_week": "On 7th", "2_weeks": "On 14th", "3_weeks": "On 21st" };
              return (
                <div key={k}>
                  <p className="text-[10px] text-slate-500">{labels[k]}</p>
                  <p className="text-sm font-semibold text-cyan-300">
                    {formatCurrency(month.idle_funds[k])}
                  </p>
                  <p className="text-[10px] text-green-400">
                    earn +₹{month.potential_earnings[k].toLocaleString("en-IN")}
                  </p>
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-slate-500 mt-2 text-center">
            * Based on ~6.5% annual return in liquid funds
          </p>
        </div>
      </div>
    </div>
  );
}
