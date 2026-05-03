"use client";

import { useEffect, useState, useCallback } from "react";
import { api, UncategorizedItem, LlmSuggestion } from "@/lib/api";

const CATEGORY_OPTIONS = [
  "Salary", "Grocery", "Utility Bills", "Fuel", "Rent Debit", "Medical",
  "Personal Care", "Food & Drinks", "Entertainment", "Shopping",
  "Travel & Transport", "Education", "Loan Debit", "Credit Card Bill",
  "Insurance Debit", "Tax", "Investment Debit", "Investment Credit",
  "Self Transfer", "Transfers(P2P) Debit", "Transfers(P2P) Credit",
  "Bank Charges", "Cash Withdrawal", "Subscriptions", "Merchant Debit",
  "Wallet Transfer", "Refund", "Cashback",
];

interface Props {
  userId: number;
  accountId: string | null;
}

export default function UncategorizedCard({ userId, accountId }: Props) {
  const [items, setItems] = useState<UncategorizedItem[]>([]);
  const [suggestions, setSuggestions] = useState<LlmSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [llmLoading, setLlmLoading] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<string>("checking");
  const [taggedIds, setTaggedIds] = useState<Set<number>>(new Set());
  const [manualTag, setManualTag] = useState<{ id: number; category: string } | null>(null);

  const loadItems = useCallback(() => {
    setLoading(true);
    api
      .getUncategorized(userId, accountId ?? undefined, 50)
      .then((data) => {
        setItems(data.items);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [userId, accountId]);

  useEffect(() => {
    loadItems();
    api.getOllamaStatus().then((s) => setOllamaStatus(s.status));
  }, [loadItems]);

  const handleLlmCategorize = async () => {
    setLlmLoading(true);
    try {
      const data = await api.categorizeWithLlm(userId, accountId ?? undefined);
      setSuggestions(data.suggestions);
    } catch {
      setSuggestions([{ error: "Failed to connect to LLM" }]);
    }
    setLlmLoading(false);
  };

  const handleAcceptSuggestion = async (suggestion: LlmSuggestion) => {
    if (!suggestion.transaction_id || !suggestion.category) return;
    try {
      await api.tagTransaction(
        suggestion.transaction_id,
        suggestion.category,
        suggestion.sub_category || ""
      );
      setTaggedIds((prev) => new Set([...prev, suggestion.transaction_id!]));
    } catch {
      // silent fail
    }
  };

  const handleManualTag = async () => {
    if (!manualTag) return;
    try {
      await api.tagTransaction(manualTag.id, manualTag.category);
      setTaggedIds((prev) => new Set([...prev, manualTag.id]));
      setManualTag(null);
    } catch {
      // silent fail
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const untaggedItems = items.filter((item) => !taggedIds.has(item.id));

  return (
    <div className="space-y-4">
      {/* Info */}
      <div className="bg-amber-900/30 border border-amber-700/30 rounded-xl p-3">
        <p className="text-xs text-amber-300">
          🏷️ These transactions couldn&apos;t be automatically categorized. You can
          use the AI assistant to suggest categories or tag them manually.
        </p>
      </div>

      {/* Ollama Status & Action */}
      <div className="bg-slate-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-medium text-white">AI Categorization</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Powered by Ollama (mistral-nemo)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <div
              className={`w-2 h-2 rounded-full ${
                ollamaStatus === "connected" ? "bg-green-400" : "bg-red-400"
              }`}
            />
            <span className="text-[10px] text-slate-500">{ollamaStatus}</span>
          </div>
        </div>

        <button
          onClick={handleLlmCategorize}
          disabled={llmLoading || ollamaStatus !== "connected"}
          className={`w-full py-2.5 rounded-lg text-sm font-medium transition-colors ${
            llmLoading || ollamaStatus !== "connected"
              ? "bg-slate-700 text-slate-500 cursor-not-allowed"
              : "bg-purple-600 text-white active:bg-purple-700"
          }`}
        >
          {llmLoading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Analyzing with AI...
            </span>
          ) : (
            `🤖 Categorize ${untaggedItems.length} Transactions`
          )}
        </button>
      </div>

      {/* LLM Suggestions */}
      {suggestions.length > 0 && (
        <div className="bg-slate-800 rounded-xl p-4">
          <h3 className="text-sm font-medium text-white mb-3">AI Suggestions</h3>
          <div className="space-y-2">
            {suggestions.map((s, i) => {
              if (s.error) {
                return (
                  <div key={i} className="bg-red-900/30 rounded-lg p-3">
                    <p className="text-xs text-red-400">{s.error}</p>
                  </div>
                );
              }
              const isTagged = s.transaction_id ? taggedIds.has(s.transaction_id) : false;
              return (
                <div
                  key={i}
                  className={`rounded-lg p-3 border ${
                    isTagged
                      ? "bg-green-900/20 border-green-700/30"
                      : "bg-slate-700/50 border-slate-600/50"
                  }`}
                >
                  <p className="text-xs text-slate-300 truncate mb-1">
                    {s.narration}
                  </p>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-900/50 text-purple-300">
                      {s.category}
                    </span>
                    {s.sub_category && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-600 text-slate-300">
                        {s.sub_category}
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        s.confidence === "high"
                          ? "bg-green-900/50 text-green-300"
                          : s.confidence === "medium"
                          ? "bg-amber-900/50 text-amber-300"
                          : "bg-red-900/50 text-red-300"
                      }`}
                    >
                      {s.confidence}
                    </span>
                  </div>
                  {s.reason && (
                    <p className="text-[10px] text-slate-500 mb-2">{s.reason}</p>
                  )}
                  {!isTagged && (
                    <button
                      onClick={() => handleAcceptSuggestion(s)}
                      className="text-[10px] px-3 py-1 rounded-md bg-green-600 text-white active:bg-green-700"
                    >
                      ✓ Accept
                    </button>
                  )}
                  {isTagged && (
                    <span className="text-[10px] text-green-400">✓ Tagged</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Manual Tagging */}
      {manualTag && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end">
          <div className="w-full max-w-[480px] mx-auto bg-slate-800 rounded-t-2xl p-4 pb-8">
            <h3 className="text-sm font-medium text-white mb-3">Tag Transaction</h3>
            <p className="text-xs text-slate-400 mb-3 truncate">
              {items.find((i) => i.id === manualTag.id)?.narration}
            </p>
            <select
              value={manualTag.category}
              onChange={(e) =>
                setManualTag({ ...manualTag, category: e.target.value })
              }
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Select category...</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                onClick={() => setManualTag(null)}
                className="flex-1 py-2.5 rounded-lg text-sm bg-slate-700 text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleManualTag}
                disabled={!manualTag.category}
                className="flex-1 py-2.5 rounded-lg text-sm bg-blue-600 text-white disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction List */}
      <div className="bg-slate-800 rounded-xl p-4">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-medium text-white">
            Uncategorized ({untaggedItems.length})
          </h3>
          <button
            onClick={loadItems}
            className="text-[10px] text-blue-400 active:text-blue-300"
          >
            Refresh
          </button>
        </div>
        <div className="space-y-2">
          {untaggedItems.map((item) => (
            <div
              key={item.id}
              className="bg-slate-700/50 rounded-lg p-3 border border-slate-600/30"
            >
              <div className="flex justify-between items-start mb-1">
                <p className="text-xs text-slate-300 flex-1 truncate mr-2">
                  {item.narration}
                </p>
                <p
                  className={`text-xs font-semibold shrink-0 ${
                    item.transaction_type === "CREDIT"
                      ? "text-green-400"
                      : "text-red-400"
                  }`}
                >
                  {item.transaction_type === "CREDIT" ? "+" : "-"}₹
                  {item.amount.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] text-slate-500">
                    {item.transaction_date}
                  </span>
                  <span className="text-[10px] text-slate-600">
                    {item.transaction_mode}
                  </span>
                  <span className="text-[10px] text-slate-600">{item.bank}</span>
                  {item.merchant_name && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-600/50 text-amber-300 truncate max-w-[140px]">
                      {item.merchant_name}
                    </span>
                  )}
                </div>
                <button
                  onClick={() =>
                    setManualTag({ id: item.id, category: "" })
                  }
                  className="text-[10px] px-2 py-0.5 rounded bg-slate-600 text-slate-300 active:bg-slate-500"
                >
                  Tag
                </button>
              </div>
            </div>
          ))}
          {untaggedItems.length === 0 && (
            <p className="text-center text-xs text-slate-500 py-4">
              🎉 All transactions are categorized!
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
