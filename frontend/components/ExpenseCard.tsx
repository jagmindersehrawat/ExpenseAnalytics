"use client";

import { useState } from "react";
import { ExpenseResponse, formatCurrency, formatMonth, BUCKET_COLORS } from "@/lib/api";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";

interface Props {
  data: ExpenseResponse;
}

export default function ExpenseCard({ data }: Props) {
  const [view, setView] = useState<"overall" | "monthly">("overall");

  if (data.buckets.length === 0) {
    return (
      <div className="bg-slate-800 rounded-xl p-6 text-center">
        <p className="text-slate-400 text-sm">No expense data available</p>
      </div>
    );
  }

  const pieData = data.buckets.map((b) => ({
    name: b.bucket,
    value: b.total,
    color: BUCKET_COLORS[b.bucket] || "#6b7280",
  }));

  return (
    <div className="space-y-4">
      {/* Toggle */}
      <div className="flex bg-slate-800 rounded-lg p-1">
        <button
          onClick={() => setView("overall")}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
            view === "overall" ? "bg-blue-600 text-white" : "text-slate-400"
          }`}
        >
          Overall
        </button>
        <button
          onClick={() => setView("monthly")}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
            view === "monthly" ? "bg-blue-600 text-white" : "text-slate-400"
          }`}
        >
          Monthly
        </button>
      </div>

      {view === "overall" ? (
        <OverallView data={data} pieData={pieData} />
      ) : (
        <MonthlyView data={data} />
      )}
    </div>
  );
}

function OverallView({
  data,
  pieData,
}: {
  data: ExpenseResponse;
  pieData: { name: string; value: number; color: string }[];
}) {
  return (
    <div className="space-y-4">
      {/* Grand Total */}
      <div className="bg-slate-800 rounded-xl p-4 text-center">
        <p className="text-xs text-slate-500">Total Expenses</p>
        <p className="text-2xl font-bold text-red-400 mt-1">
          ₹{data.grand_total.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
        </p>
      </div>

      {/* Pie Chart */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-2">Category Split</h3>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={80}
                paddingAngle={2}
                dataKey="value"
              >
                {pieData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#0f172a",
                }}
                itemStyle={{ color: "#0f172a" }}
                labelStyle={{ color: "#334155", fontWeight: 600 }}
                formatter={(value: number) => [`₹${value.toLocaleString("en-IN")}`, undefined]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        {/* Legend */}
        <div className="grid grid-cols-2 gap-1.5 mt-2">
          {pieData.map((d) => (
            <div key={d.name} className="flex items-center gap-1.5">
              <div
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: d.color }}
              />
              <span className="text-[10px] text-slate-400 truncate">{d.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bucket Details */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Expense Buckets</h3>
        <div className="space-y-2.5">
          {data.buckets.map((b) => (
            <div key={b.bucket}>
              <div className="flex justify-between items-center mb-1">
                <div className="flex items-center gap-2">
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: BUCKET_COLORS[b.bucket] || "#6b7280" }}
                  />
                  <span className="text-xs text-slate-300">{b.bucket}</span>
                </div>
                <span className="text-xs text-slate-400">
                  {formatCurrency(b.total)} ({b.percentage}%)
                </span>
              </div>
              <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${b.percentage}%`,
                    backgroundColor: BUCKET_COLORS[b.bucket] || "#6b7280",
                  }}
                />
              </div>
              <div className="flex justify-between mt-0.5">
                <span className="text-[10px] text-slate-600">
                  {b.count} transactions
                </span>
                <span className="text-[10px] text-slate-600">
                  avg {formatCurrency(b.average)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MonthlyView({ data }: { data: ExpenseResponse }) {
  // Reverse so latest month is first (left-most)
  const months = [...data.monthly].reverse();

  const [selectedMonth, setSelectedMonth] = useState(0);

  const chartData = months.map((m) => ({
    month: formatMonth(m.month),
    total: m.total,
  }));

  const month = months[selectedMonth];

  return (
    <div className="space-y-4">
      {/* Monthly Trend */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Monthly Spend Trend</h3>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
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
              <Bar dataKey="total" fill="#ef4444" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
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
                ? "bg-red-600 text-white"
                : "bg-slate-800 text-slate-400 border border-slate-600"
            }`}
          >
            {formatMonth(m.month)}
          </button>
        ))}
      </div>

      {/* Selected Month Breakdown */}
      {month && (
        <div className="bg-slate-800 rounded-xl p-4">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-sm font-medium text-white">
              {formatMonth(month.month)}
            </h3>
            <span className="text-sm font-bold text-red-400">
              {formatCurrency(month.total)}
            </span>
          </div>
          <div className="space-y-2">
            {Object.entries(month.categories)
              .sort(([, a], [, b]) => b - a)
              .map(([cat, amount]) => (
                <div key={cat} className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: BUCKET_COLORS[cat] || "#6b7280" }}
                    />
                    <span className="text-xs text-slate-300">{cat}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-400">
                      {formatCurrency(amount)}
                    </span>
                    <span className="text-[10px] text-slate-600 ml-1">
                      ({((amount / month.total) * 100).toFixed(1)}%)
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
