const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function fetchApi<T>(path: string, method: "GET" | "POST" = "GET", body?: unknown): Promise<T> {
  const opts: RequestInit = { method };
  if (body) {
    opts.headers = { "Content-Type": "application/json" };
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${path}`, opts);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

// ---------- Types ----------

export interface Account {
  account_id: string;
  bank: string;
  fip_id: string;
  transaction_count: number;
}

export interface MonthCashFlow {
  month: string;
  cash_in: number;
  cash_out: number;
  net_flow: number;
}

export interface CashFlowStats {
  max: number;
  min: number;
  average: number;
  most_occurred: number;
}

export interface CashFlowResponse {
  user_id: number;
  account_id: string | null;
  months: MonthCashFlow[];
  summary: {
    cash_in: CashFlowStats;
    cash_out: CashFlowStats;
  };
}

export interface WeeklyBreakdown {
  week: number;
  cash_in: number;
  cash_out: number;
  net_flow: number;
  end_balance: number;
}

export interface IdleFunds {
  "1_week": number;
  "2_weeks": number;
  "3_weeks": number;
}

export interface FreeCashFlowMonth {
  month: string;
  weekly_breakdown: WeeklyBreakdown[];
  total_cash_in: number;
  total_cash_out: number;
  min_balance: number;
  avg_balance: number;
  idle_funds: IdleFunds;
  potential_earnings: IdleFunds;
}

export interface FreeCashFlowResponse {
  user_id: number;
  account_id: string | null;
  months: FreeCashFlowMonth[];
}

export interface SipEntry {
  amount: number;
  frequency: number;
  sample_narration: string;
}

export interface SipMonthly {
  month: string;
  invested: number;
  redeemed: number;
  count: number;
}

export interface SipResponse {
  user_id: number;
  account_id: string | null;
  monthly: SipMonthly[];
  total_invested: number;
  total_redeemed: number;
  sip_count: number;
  sips: SipEntry[];
}

export interface ExpenseBucket {
  bucket: string;
  total: number;
  count: number;
  average: number;
  percentage: number;
}

export interface ExpenseMonthly {
  month: string;
  total: number;
  categories: Record<string, number>;
}

export interface ExpenseResponse {
  user_id: number;
  account_id: string | null;
  buckets: ExpenseBucket[];
  monthly: ExpenseMonthly[];
  grand_total: number;
}

export interface UncategorizedItem {
  id: number;
  transaction_date: string;
  amount: number;
  transaction_type: string;
  narration: string;
  merchant_name: string;
  category: string;
  sub_category: string;
  transaction_mode: string;
  bank: string;
}

export interface LlmSuggestion {
  index?: number;
  transaction_id?: number;
  narration?: string;
  category?: string;
  sub_category?: string;
  confidence?: string;
  reason?: string;
  error?: string;
}

export interface CorrectionItem {
  transaction_id: number;
  narration: string;
  amount: number;
  transaction_type: string;
  transaction_mode: string;
  ai_category: string;
  ai_sub_category: string;
  user_category: string;
  user_sub_category: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface RetirementCalc {
  monthly_expense: number;
  future_monthly_expense: number;
  future_annual_expense: number;
  retirement_corpus: number;
  current_age: number;
  retirement_age: number;
  life_expectancy: number;
  years_to_retire: number;
  years_in_retirement: number;
  inflation_rate: number;
  post_retirement_return: number;
  monthly_post_retire_income: number;
  income_growth_rate: number;
  future_annual_income: number;
  net_future_annual_expense: number;
  lump_sum_at_retirement: number;
  gross_corpus: number;
  net_corpus: number;
}

export interface PassiveIncomeSource {
  category: string;
  label: string;
  total_amount: number;
  monthly_average: number;
  months_present: number;
  total_months: number;
  frequency_pct: number;
}

// ---------- API calls ----------

export const api = {
  getUsers: () => fetchApi<{ users: number[]; count: number }>("/api/users"),

  getAccounts: (userId: number) =>
    fetchApi<{ user_id: number; accounts: Account[] }>(
      `/api/users/${userId}/accounts`
    ),

  getCashFlow: (userId: number, accountId?: string) =>
    fetchApi<CashFlowResponse>(
      `/api/users/${userId}/cash-flow${accountId ? `?account_id=${accountId}` : ""}`
    ),

  getFreeCashFlow: (userId: number, accountId?: string) =>
    fetchApi<FreeCashFlowResponse>(
      `/api/users/${userId}/free-cash-flow${accountId ? `?account_id=${accountId}` : ""}`
    ),

  getSipSummary: (userId: number, accountId?: string) =>
    fetchApi<SipResponse>(
      `/api/users/${userId}/sip-summary${accountId ? `?account_id=${accountId}` : ""}`
    ),

  getExpenses: (userId: number, accountId?: string) =>
    fetchApi<ExpenseResponse>(
      `/api/users/${userId}/expenses${accountId ? `?account_id=${accountId}` : ""}`
    ),

  getUncategorized: (userId: number, accountId?: string, limit = 50) =>
    fetchApi<{ items: UncategorizedItem[]; count: number }>(
      `/api/users/${userId}/uncategorized?limit=${limit}${accountId ? `&account_id=${accountId}` : ""}`
    ),

  categorizeWithLlm: (userId: number, accountId?: string) =>
    fetchApi<{ suggestions: LlmSuggestion[] }>(
      `/api/users/${userId}/categorize${accountId ? `?account_id=${accountId}` : ""}`,
      "POST"
    ),

  tagTransaction: (txnId: number, category: string, subCategory = "") =>
    fetchApi<{ success: boolean }>(
      `/api/transactions/${txnId}/tag?category=${encodeURIComponent(category)}&sub_category=${encodeURIComponent(subCategory)}`,
      "POST"
    ),

  saveCorrections: (userId: number, corrections: CorrectionItem[]) =>
    fetchApi<{ success: boolean; saved_count: number; message: string }>(
      `/api/users/${userId}/save-corrections`,
      "POST",
      { corrections }
    ),

  getTrainingStats: () =>
    fetchApi<{ total_entries: number; corrections: number; confirmations: number }>(
      "/api/training-stats"
    ),

  getOllamaStatus: () => fetchApi<{ status: string; models?: string[] }>("/api/ollama/status"),

  getLatestMonthlyExpense: (userId: number, accountId?: string) =>
    fetchApi<{ month: string | null; total_expense: number }>(
      `/api/users/${userId}/latest-monthly-expense${accountId ? `?account_id=${accountId}` : ""}`
    ),

  getPassiveIncome: (userId: number, accountId?: string) =>
    fetchApi<{ sources: PassiveIncomeSource[]; total_monthly_passive: number }>(
      `/api/users/${userId}/passive-income${accountId ? `?account_id=${accountId}` : ""}`
    ),

  retirementChat: (userId: number, messages: ChatMessage[], monthlyExpense: number, passiveIncomeSources: PassiveIncomeSource[] = []) =>
    fetchApi<{ reply: string; calculation: RetirementCalc | null }>(
      `/api/users/${userId}/retirement-chat`,
      "POST",
      { messages, monthly_expense: monthlyExpense, passive_income_sources: passiveIncomeSources }
    ),

  financeQA: (question: string) =>
    fetchApi<{ answer: string; sources: { source: string; relevance: number }[] }>(
      "/api/finance-qa",
      "POST",
      { question }
    ),
};

// ---------- Helpers ----------

export function formatCurrency(amount: number): string {
  if (Math.abs(amount) >= 10000000) return `₹${(amount / 10000000).toFixed(2)}Cr`;
  if (Math.abs(amount) >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
  if (Math.abs(amount) >= 1000) return `₹${(amount / 1000).toFixed(1)}K`;
  return `₹${amount.toFixed(0)}`;
}

export function formatMonth(ym: string): string {
  const [y, m] = ym.split("-");
  const months = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[parseInt(m)]} '${y.slice(2)}`;
}

export const BUCKET_COLORS: Record<string, string> = {
  "Living Essentials": "#22c55e",
  "Food & Lifestyle": "#f59e0b",
  "Travel": "#3b82f6",
  "Education": "#a855f7",
  "Financial Obligations": "#ef4444",
  "Tax": "#f97316",
  "Banking": "#64748b",
  "Transfers": "#06b6d4",
  "Investments": "#10b981",
  "Uncategorized": "#6b7280",
};
