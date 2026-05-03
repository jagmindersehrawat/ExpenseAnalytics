"use client";

import { useEffect, useState } from "react";
import {
  api,
  CashFlowResponse,
  FreeCashFlowResponse,
  SipResponse,
  ExpenseResponse,
  formatMonth,
  formatCurrency,
  BUCKET_COLORS,
} from "@/lib/api";
import CashFlowCard from "./CashFlowCard";
import FreeCashFlowCard from "./FreeCashFlowCard";
import SipCard from "./SipCard";
import ExpenseCard from "./ExpenseCard";
import UncategorizedCard from "./UncategorizedCard";

interface Props {
  userId: number;
  accountId: string | null;
  bankName: string;
}

type Tab = "overview" | "cashflow" | "idle" | "sip" | "expenses" | "tag";

export default function Dashboard({ userId, accountId, bankName }: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [cashFlow, setCashFlow] = useState<CashFlowResponse | null>(null);
  const [freeCashFlow, setFreeCashFlow] = useState<FreeCashFlowResponse | null>(null);
  const [sipData, setSipData] = useState<SipResponse | null>(null);
  const [expenseData, setExpenseData] = useState<ExpenseResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const acct = accountId ?? undefined;
    Promise.allSettled([
      api.getCashFlow(userId, acct),
      api.getFreeCashFlow(userId, acct),
      api.getSipSummary(userId, acct),
      api.getExpenses(userId, acct),
    ]).then(([cf, fcf, sip, exp]) => {
      setCashFlow(cf.status === "fulfilled" ? cf.value : null);
      setFreeCashFlow(fcf.status === "fulfilled" ? fcf.value : null);
      setSipData(sip.status === "fulfilled" ? sip.value : null);
      setExpenseData(exp.status === "fulfilled" ? exp.value : null);
      setLoading(false);
    });
  }, [userId, accountId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const tabs: { key: Tab; label: string; icon: string }[] = [
    { key: "overview", label: "Overview", icon: "📊" },
    { key: "cashflow", label: "Cash Flow", icon: "💸" },
    { key: "idle", label: "Idle Funds", icon: "🏦" },
    { key: "sip", label: "SIPs", icon: "📈" },
    { key: "expenses", label: "Expenses", icon: "🧾" },
    { key: "tag", label: "Tag", icon: "🏷️" },
  ];

  return (
    <div>
      {/* Tab Navigation */}
      <div className="sticky top-[72px] z-40 bg-slate-900/95 backdrop-blur border-b border-slate-700/50">
        <div className="flex overflow-x-auto px-2 scrollbar-hide">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`shrink-0 flex flex-col items-center px-3 py-2 text-xs transition-colors ${
                tab === t.key
                  ? "text-blue-400 border-b-2 border-blue-400"
                  : "text-slate-500"
              }`}
            >
              <span className="text-base">{t.icon}</span>
              <span className="mt-0.5">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="px-4 py-3">
        <p className="text-xs text-slate-500 mb-3">
          {bankName} • User {userId}
        </p>

        {tab === "overview" && (
          <OverviewTab
            cashFlow={cashFlow}
            freeCashFlow={freeCashFlow}
            sipData={sipData}
            expenseData={expenseData}
          />
        )}
        {tab === "cashflow" && cashFlow && <CashFlowCard data={cashFlow} />}
        {tab === "idle" && freeCashFlow && <FreeCashFlowCard data={freeCashFlow} />}
        {tab === "sip" && sipData && <SipCard data={sipData} />}
        {tab === "expenses" && expenseData && <ExpenseCard data={expenseData} />}
        {tab === "tag" && (
          <UncategorizedCard userId={userId} accountId={accountId} />
        )}
      </div>
    </div>
  );
}

function OverviewTab({
  cashFlow,
  freeCashFlow,
  sipData,
  expenseData,
}: {
  cashFlow: CashFlowResponse | null;
  freeCashFlow: FreeCashFlowResponse | null;
  sipData: SipResponse | null;
  expenseData: ExpenseResponse | null;
}) {
  // Collect all available months across datasets, sorted latest-first
  const allMonths = Array.from(
    new Set([
      ...(cashFlow?.months?.map((m) => m.month) ?? []),
      ...(freeCashFlow?.months?.map((m) => m.month) ?? []),
      ...(sipData?.monthly?.map((m) => m.month) ?? []),
      ...(expenseData?.monthly?.map((m) => m.month) ?? []),
    ])
  ).sort().reverse();

  const [selectedMonth, setSelectedMonth] = useState(
    allMonths.length > 0 ? allMonths[0] : ""
  );

  if (allMonths.length === 0) {
    return (
      <div className="bg-slate-800 rounded-xl p-6 text-center">
        <p className="text-slate-400 text-sm">No transaction data available</p>
      </div>
    );
  }

  // Find data for the selected month
  const monthCf = cashFlow?.months?.find((m) => m.month === selectedMonth);
  const monthFcf = freeCashFlow?.months?.find((m) => m.month === selectedMonth);
  const monthSip = sipData?.monthly?.find((m) => m.month === selectedMonth);
  const monthExp = expenseData?.monthly?.find((m) => m.month === selectedMonth);
  const monthExpTotal = monthExp?.total ?? 0;
  const monthExpCats = monthExp?.categories ?? {};

  return (
    <div className="space-y-3">
      {/* Month Selector */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {allMonths.map((m) => (
          <button
            key={m}
            onClick={() => setSelectedMonth(m)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              selectedMonth === m
                ? "bg-blue-600 text-white"
                : "bg-slate-800 text-slate-400 border border-slate-600"
            }`}
          >
            {formatMonth(m)}
          </button>
        ))}
      </div>

      {/* Cash In / Out / Net */}
      <div className="grid grid-cols-3 gap-2">
        <StatCard
          label="Cash In"
          value={monthCf?.cash_in ?? 0}
          color="text-green-400"
        />
        <StatCard
          label="Cash Out"
          value={monthCf?.cash_out ?? 0}
          color="text-red-400"
        />
        <StatCard
          label="Net Flow"
          value={monthCf?.net_flow ?? 0}
          color={
            (monthCf?.net_flow ?? 0) >= 0 ? "text-green-400" : "text-red-400"
          }
          showSign
        />
      </div>

      {/* Idle Funds Opportunity */}
      {monthFcf && (
        <div className="bg-gradient-to-r from-blue-900/40 to-cyan-900/40 border border-blue-700/30 rounded-xl p-4">
          <h3 className="text-sm font-medium text-blue-300 mb-1">
            💡 Idle Funds Opportunity
          </h3>
          <p className="text-[10px] text-slate-500 mb-3">
            Account balance available for deployment in liquid/short-term funds
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(["1_week", "2_weeks", "3_weeks"] as const).map((k) => {
              const labels = {
                "1_week": "On 7th",
                "2_weeks": "On 14th",
                "3_weeks": "On 21st",
              };
              return (
                <div key={k} className="text-center">
                  <p className="text-[10px] text-slate-500">{labels[k]}</p>
                  <p className="text-sm font-semibold text-cyan-300">
                    {formatCurrency(monthFcf.idle_funds[k])}
                  </p>
                  <p className="text-[10px] text-green-400">
                    earn +₹{monthFcf.potential_earnings[k].toLocaleString("en-IN")}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between mt-3 pt-2 border-t border-blue-800/30 text-[10px]">
            <span className="text-slate-500">
              Min bal: {formatCurrency(monthFcf.min_balance)}
            </span>
            <span className="text-slate-500">
              Avg bal: {formatCurrency(monthFcf.avg_balance)}
            </span>
          </div>
        </div>
      )}

      {/* Expense Split for the month */}
      {monthExpTotal > 0 && (
        <div className="bg-slate-800 rounded-xl p-4">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-sm font-medium text-white">Expense Split</h3>
            <span className="text-xs text-red-400 font-semibold">
              {formatCurrency(monthExpTotal)}
            </span>
          </div>
          <div className="space-y-2">
            {Object.entries(monthExpCats)
              .sort(([, a], [, b]) => b - a)
              .slice(0, 8)
              .map(([bucket, amount]) => {
                const pct =
                  monthExpTotal > 0
                    ? ((amount / monthExpTotal) * 100).toFixed(1)
                    : "0";
                return (
                  <div key={bucket} className="flex items-center gap-2">
                    <div className="w-24 text-xs text-slate-400 truncate">
                      {bucket}
                    </div>
                    <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor:
                            BUCKET_COLORS[bucket] || "#6b7280",
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 w-16 text-right">
                      {formatCurrency(amount)}
                    </span>
                    <span className="text-[10px] text-slate-600 w-10 text-right">
                      {pct}%
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* SIP Activity for the month */}
      {monthSip && (monthSip.invested > 0 || monthSip.redeemed > 0) && (
        <div className="bg-slate-800 rounded-xl p-4">
          <h3 className="text-sm font-medium text-white mb-2">📈 SIP Activity</h3>
          <div className="flex justify-between text-xs">
            <div>
              <p className="text-slate-400">Invested</p>
              <p className="text-purple-400 font-semibold">
                {formatCurrency(monthSip.invested)}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Redeemed</p>
              <p className="text-amber-400 font-semibold">
                {formatCurrency(monthSip.redeemed)}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Transactions</p>
              <p className="text-blue-400 font-semibold">{monthSip.count}</p>
            </div>
          </div>
        </div>
      )}

      {/* Monthly summary stats (min/max/avg across all months for context) */}
      {cashFlow?.summary?.cash_in && (
        <div className="bg-slate-800/60 rounded-xl p-3">
          <h4 className="text-[10px] text-slate-500 uppercase tracking-wide mb-2">
            All-time monthly range
          </h4>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Max In</span>
              <span className="text-green-400/70">
                {formatCurrency(cashFlow.summary.cash_in.max)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Max Out</span>
              <span className="text-red-400/70">
                {formatCurrency(cashFlow.summary.cash_out.max)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Avg In</span>
              <span className="text-green-400/70">
                {formatCurrency(cashFlow.summary.cash_in.average)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Avg Out</span>
              <span className="text-red-400/70">
                {formatCurrency(cashFlow.summary.cash_out.average)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
  showSign,
}: {
  label: string;
  value: number;
  color: string;
  showSign?: boolean;
}) {
  const sign = showSign && value !== 0 ? (value > 0 ? "+" : "") : "";
  return (
    <div className="bg-slate-800 rounded-xl p-3">
      <p className="text-[10px] text-slate-500 uppercase tracking-wide">{label}</p>
      <p className={`text-base font-bold ${color} mt-1`}>
        {sign}{formatCurrency(value)}
      </p>
    </div>
  );
}
