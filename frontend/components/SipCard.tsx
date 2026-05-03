"use client";

import { SipResponse, formatCurrency, formatMonth } from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";

interface Props {
  data: SipResponse;
}

export default function SipCard({ data }: Props) {
  if (data.sip_count === 0) {
    return (
      <div className="bg-slate-800 rounded-xl p-6 text-center">
        <p className="text-4xl mb-2">📈</p>
        <p className="text-slate-400 text-sm">No SIP/investment transactions detected</p>
        <p className="text-slate-500 text-xs mt-1">
          Investment instalments are identified from narration patterns and categories
        </p>
      </div>
    );
  }

  // Reverse so latest month is on the left
  const reversedMonthly = [...data.monthly].reverse();

  const chartData = reversedMonthly.map((m) => ({
    month: formatMonth(m.month),
    Invested: m.invested,
    Redeemed: m.redeemed,
  }));

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-slate-800 rounded-xl p-3 text-center">
          <p className="text-[10px] text-slate-500">Total Invested</p>
          <p className="text-sm font-bold text-purple-400">
            {formatCurrency(data.total_invested)}
          </p>
        </div>
        <div className="bg-slate-800 rounded-xl p-3 text-center">
          <p className="text-[10px] text-slate-500">Redeemed</p>
          <p className="text-sm font-bold text-amber-400">
            {formatCurrency(data.total_redeemed)}
          </p>
        </div>
        <div className="bg-slate-800 rounded-xl p-3 text-center">
          <p className="text-[10px] text-slate-500">SIP Txns</p>
          <p className="text-sm font-bold text-blue-400">{data.sip_count}</p>
        </div>
      </div>

      {/* Monthly Chart */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Monthly SIP Activity</h3>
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
                formatter={(value: number, name: string) => [
                  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`,
                  name,
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar dataKey="Invested" fill="#a855f7" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Redeemed" fill="#f59e0b" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detected SIPs */}
      {data.sips.length > 0 && (
        <div className="bg-slate-800 rounded-xl p-4">
          <h3 className="text-sm font-medium text-white mb-3">
            Detected Recurring Investments
          </h3>
          <div className="space-y-2">
            {data.sips.map((sip, i) => (
              <div
                key={i}
                className="bg-slate-700/50 rounded-lg p-3 border-l-2 border-purple-500"
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-slate-300 truncate">
                      {sip.sample_narration}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Occurred {sip.frequency} times
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-purple-400 ml-2 shrink-0">
                    ₹{sip.amount.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monthly Table — latest first */}
      <div className="bg-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-medium text-white mb-3">Monthly Detail</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-500 border-b border-slate-700">
              <th className="text-left py-2">Month</th>
              <th className="text-right py-2">Invested</th>
              <th className="text-right py-2">Redeemed</th>
              <th className="text-right py-2">Count</th>
            </tr>
          </thead>
          <tbody>
            {reversedMonthly.map((m) => (
              <tr key={m.month} className="border-b border-slate-700/50">
                <td className="py-2 text-slate-300">{formatMonth(m.month)}</td>
                <td className="py-2 text-right text-purple-400">
                  ₹{m.invested.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </td>
                <td className="py-2 text-right text-amber-400">
                  ₹{m.redeemed.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </td>
                <td className="py-2 text-right text-slate-400">{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
