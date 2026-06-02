"use client";

import { useEffect, useState, useCallback } from "react";
import { api, UncategorizedItem, LlmSuggestion, CorrectionItem } from "@/lib/api";

const CATEGORY_OPTIONS = [
  "Salary", "Grocery", "Utility Bills", "Fuel", "Rent Debit", "Medical",
  "Personal Care", "Food & Drinks", "Entertainment", "Shopping",
  "Travel & Transport", "Education", "Loan Debit", "Credit Card Bill",
  "Insurance Debit", "Tax", "Investment Debit", "Investment Credit",
  "Self Transfer", "Transfers(P2P) Debit", "Transfers(P2P) Credit",
  "Bank Charges", "Cash Withdrawal", "Subscriptions", "Merchant Debit",
  "Wallet Transfer", "Refund", "Cashback", "Alcohol", "Home Improvement",
  "Gaming/Gambling",
];

const SUB_CATEGORY_OPTIONS = [
  "Monthly Salary", "Variable Income", "Bank Account Interest", "Dividend",
  "Cashback", "Refund", "Tax Refund", "Pension", "Rent Credit",
  "Equities & Mutual Funds", "Equities & Mutual Funds Credit",
  "Fixed Deposit In", "Fixed Deposit Out", "Gold", "Loan Credit",
  "Insurance Payout Credit", "Cash Deposit", "Grocery Purchase",
  "Electricity Bill", "Phone & Internet Bill", "Other Utility Bill",
  "Fuel", "Rent Debit", "Hospital", "Pharmacy", "Personal Care",
  "Dining Out", "Ordering In", "Entertainment", "Movies & Cinema",
  "Alcohol", "Apparel", "Electronics", "Jewellery", "Home Improvement",
  "Streaming Services", "Cloud Service Subscriptions", "Cab", "Bus",
  "Train", "Flight", "Tolls", "Travel", "Education",
  "Loan EMI Paid", "Credit Card Bill", "Insurance Premium Paid",
  "Income Tax Liability", "Other Fees", "Penalty", "Self Transfer",
  "P2P Outward", "P2P Inward", "P2M Outward", "P2M Inward",
  "Wallet Transfer", "Cash Withdrawal", "Gaming/Gambling",
];

interface EditableSuggestion extends LlmSuggestion {
  edited_category?: string;
  edited_sub_category?: string;
  isEditing?: boolean;
}

interface Props {
  userId: number;
  accountId: string | null;
}

export default function UncategorizedCard({ userId, accountId }: Props) {
  const [items, setItems] = useState<UncategorizedItem[]>([]);
  const [suggestions, setSuggestions] = useState<EditableSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [llmLoading, setLlmLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<string>("checking");
  const [taggedIds, setTaggedIds] = useState<Set<number>>(new Set());
  const [manualTag, setManualTag] = useState<{
    id: number;
    category: string;
    sub_category: string;
    narration: string;
    amount: number;
    transaction_type: string;
    transaction_mode: string;
  } | null>(null);
  const [trainingStats, setTrainingStats] = useState<{
    total_entries: number;
    corrections: number;
  } | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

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
    api.getTrainingStats().then(setTrainingStats).catch(() => {});
  }, [loadItems]);

  const handleLlmCategorize = async () => {
    setLlmLoading(true);
    setSaveMessage(null);
    try {
      const data = await api.categorizeWithLlm(userId, accountId ?? undefined);
      // Initialize editable suggestions
      const editable: EditableSuggestion[] = data.suggestions.map((s) => ({
        ...s,
        edited_category: s.category || "",
        edited_sub_category: s.sub_category || "",
        isEditing: false,
      }));
      setSuggestions(editable);
    } catch {
      setSuggestions([{ error: "Failed to connect to LLM" }]);
    }
    setLlmLoading(false);
  };

  const handleEditSuggestion = (index: number) => {
    setSuggestions((prev) =>
      prev.map((s, i) => (i === index ? { ...s, isEditing: true } : s))
    );
  };

  const handleUpdateCategory = (index: number, category: string) => {
    setSuggestions((prev) =>
      prev.map((s, i) => (i === index ? { ...s, edited_category: category } : s))
    );
  };

  const handleUpdateSubCategory = (index: number, subCategory: string) => {
    setSuggestions((prev) =>
      prev.map((s, i) =>
        i === index ? { ...s, edited_sub_category: subCategory } : s
      )
    );
  };

  const handleConfirmEdit = (index: number) => {
    setSuggestions((prev) =>
      prev.map((s, i) => (i === index ? { ...s, isEditing: false } : s))
    );
  };

  const handleAcceptSuggestion = async (suggestion: EditableSuggestion) => {
    if (!suggestion.transaction_id || !suggestion.edited_category) return;

    const item = items.find((i) => i.id === suggestion.transaction_id);
    const corrections: CorrectionItem[] = [
      {
        transaction_id: suggestion.transaction_id,
        narration: suggestion.narration || "",
        amount: item?.amount || 0,
        transaction_type: item?.transaction_type || "",
        transaction_mode: item?.transaction_mode || "",
        ai_category: suggestion.category || "",
        ai_sub_category: suggestion.sub_category || "",
        user_category: suggestion.edited_category || suggestion.category || "",
        user_sub_category:
          suggestion.edited_sub_category || suggestion.sub_category || "",
      },
    ];

    try {
      await api.saveCorrections(userId, corrections);
      setTaggedIds((prev) => new Set([...prev, suggestion.transaction_id!]));
      api.getTrainingStats().then(setTrainingStats).catch(() => {});
    } catch {
      // silent fail
    }
  };

  const handleSaveAll = async () => {
    const untagged = suggestions.filter(
      (s) => !s.error && s.transaction_id && !taggedIds.has(s.transaction_id!)
    );
    if (untagged.length === 0) return;

    setSaving(true);
    setSaveMessage(null);

    const corrections: CorrectionItem[] = untagged.map((s) => {
      const item = items.find((i) => i.id === s.transaction_id);
      return {
        transaction_id: s.transaction_id!,
        narration: s.narration || "",
        amount: item?.amount || 0,
        transaction_type: item?.transaction_type || "",
        transaction_mode: item?.transaction_mode || "",
        ai_category: s.category || "",
        ai_sub_category: s.sub_category || "",
        user_category: s.edited_category || s.category || "",
        user_sub_category: s.edited_sub_category || s.sub_category || "",
      };
    });

    try {
      const result = await api.saveCorrections(userId, corrections);
      const newTagged = new Set(taggedIds);
      untagged.forEach((s) => newTagged.add(s.transaction_id!));
      setTaggedIds(newTagged);
      setSaveMessage(result.message);
      api.getTrainingStats().then(setTrainingStats).catch(() => {});
    } catch {
      setSaveMessage("Failed to save. Please try again.");
    }
    setSaving(false);
  };

  const handleManualTag = async () => {
    if (!manualTag || !manualTag.category) return;

    const corrections: CorrectionItem[] = [
      {
        transaction_id: manualTag.id,
        narration: manualTag.narration,
        amount: manualTag.amount,
        transaction_type: manualTag.transaction_type,
        transaction_mode: manualTag.transaction_mode,
        ai_category: "",
        ai_sub_category: "",
        user_category: manualTag.category,
        user_sub_category: manualTag.sub_category,
      },
    ];

    try {
      await api.saveCorrections(userId, corrections);
      setTaggedIds((prev) => new Set([...prev, manualTag.id]));
      setManualTag(null);
      api.getTrainingStats().then(setTrainingStats).catch(() => {});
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
  const pendingSuggestions = suggestions.filter(
    (s) => !s.error && s.transaction_id && !taggedIds.has(s.transaction_id!)
  );

  return (
    <div className="space-y-4">
      {/* Training Stats */}
      {trainingStats && trainingStats.total_entries > 0 && (
        <div className="bg-blue-900/20 border border-blue-700/30 rounded-xl p-3">
          <p className="text-xs text-blue-300">
            🧠 AI has learned from{" "}
            <span className="font-semibold">{trainingStats.total_entries}</span>{" "}
            of your categorizations
            {trainingStats.corrections > 0 && (
              <span>
                {" "}
                ({trainingStats.corrections} corrections applied)
              </span>
            )}
          </p>
        </div>
      )}

      {/* Info */}
      <div className="bg-amber-900/30 border border-amber-700/30 rounded-xl p-3">
        <p className="text-xs text-amber-300">
          🏷️ These transactions couldn&apos;t be automatically categorized. Use
          AI to suggest categories, then edit and save. Your corrections train
          the AI for better future results.
        </p>
      </div>

      {/* Ollama Status & Action */}
      <div className="bg-slate-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-medium text-white">AI Categorization</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Powered by Ollama (mistral-nemo) • Learns from your edits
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

      {/* LLM Suggestions with Edit capability */}
      {suggestions.length > 0 && (
        <div className="bg-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-white">
              AI Suggestions
              {pendingSuggestions.length > 0 && (
                <span className="text-slate-400 font-normal">
                  {" "}
                  ({pendingSuggestions.length} pending)
                </span>
              )}
            </h3>
            {pendingSuggestions.length > 0 && (
              <button
                onClick={handleSaveAll}
                disabled={saving}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  saving
                    ? "bg-slate-700 text-slate-500"
                    : "bg-green-600 text-white active:bg-green-700"
                }`}
              >
                {saving ? "Saving..." : `✓ Save All (${pendingSuggestions.length})`}
              </button>
            )}
          </div>

          {saveMessage && (
            <div className="bg-green-900/30 border border-green-700/30 rounded-lg p-2 mb-3">
              <p className="text-xs text-green-300">{saveMessage}</p>
            </div>
          )}

          <div className="space-y-2 max-h-[500px] overflow-y-auto">
            {suggestions.map((s, i) => {
              if (s.error) {
                return (
                  <div key={i} className="bg-red-900/30 rounded-lg p-3">
                    <p className="text-xs text-red-400">{s.error}</p>
                  </div>
                );
              }
              const isTagged = s.transaction_id
                ? taggedIds.has(s.transaction_id)
                : false;
              const isEdited =
                s.edited_category !== s.category ||
                s.edited_sub_category !== s.sub_category;

              return (
                <div
                  key={i}
                  className={`rounded-lg p-3 border ${
                    isTagged
                      ? "bg-green-900/20 border-green-700/30"
                      : isEdited
                      ? "bg-amber-900/10 border-amber-700/30"
                      : "bg-slate-700/50 border-slate-600/50"
                  }`}
                >
                  <p className="text-xs text-slate-300 truncate mb-1">
                    {s.narration}
                  </p>

                  {s.isEditing ? (
                    /* Edit Mode */
                    <div className="space-y-2 mt-2">
                      <div>
                        <label className="text-[10px] text-slate-500 block mb-0.5">
                          Category
                        </label>
                        <select
                          value={s.edited_category || ""}
                          onChange={(e) => handleUpdateCategory(i, e.target.value)}
                          className="w-full bg-slate-700 border border-slate-600 rounded-md px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                          <option value="">Select...</option>
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block mb-0.5">
                          Sub-category
                        </label>
                        <select
                          value={s.edited_sub_category || ""}
                          onChange={(e) =>
                            handleUpdateSubCategory(i, e.target.value)
                          }
                          className="w-full bg-slate-700 border border-slate-600 rounded-md px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                          <option value="">Select...</option>
                          {SUB_CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={() => handleConfirmEdit(i)}
                        className="text-[10px] px-3 py-1 rounded-md bg-blue-600 text-white active:bg-blue-700"
                      >
                        Done Editing
                      </button>
                    </div>
                  ) : (
                    /* Display Mode */
                    <>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full ${
                            isEdited
                              ? "bg-amber-900/50 text-amber-300"
                              : "bg-purple-900/50 text-purple-300"
                          }`}
                        >
                          {s.edited_category || s.category}
                          {isEdited && " ✎"}
                        </span>
                        {(s.edited_sub_category || s.sub_category) && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-600 text-slate-300">
                            {s.edited_sub_category || s.sub_category}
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
                        <p className="text-[10px] text-slate-500 mb-2">
                          {s.reason}
                        </p>
                      )}
                      {!isTagged && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleEditSuggestion(i)}
                            className="text-[10px] px-3 py-1 rounded-md bg-slate-600 text-slate-300 active:bg-slate-500"
                          >
                            ✎ Edit
                          </button>
                          <button
                            onClick={() => handleAcceptSuggestion(s)}
                            className="text-[10px] px-3 py-1 rounded-md bg-green-600 text-white active:bg-green-700"
                          >
                            ✓ Accept
                          </button>
                        </div>
                      )}
                      {isTagged && (
                        <span className="text-[10px] text-green-400">
                          ✓ Saved
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Manual Tagging Modal */}
      {manualTag && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end">
          <div className="w-full max-w-[480px] mx-auto bg-slate-800 rounded-t-2xl p-4 pb-8">
            <h3 className="text-sm font-medium text-white mb-3">
              Tag Transaction
            </h3>
            <p className="text-xs text-slate-400 mb-3 truncate">
              {manualTag.narration}
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">
                  Category
                </label>
                <select
                  value={manualTag.category}
                  onChange={(e) =>
                    setManualTag({ ...manualTag, category: e.target.value })
                  }
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select category...</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">
                  Sub-category (optional)
                </label>
                <select
                  value={manualTag.sub_category}
                  onChange={(e) =>
                    setManualTag({ ...manualTag, sub_category: e.target.value })
                  }
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select sub-category...</option>
                  {SUB_CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2 mt-4">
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
                Save & Train AI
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
        <div className="space-y-2 max-h-[400px] overflow-y-auto">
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
                    setManualTag({
                      id: item.id,
                      category: "",
                      sub_category: "",
                      narration: item.narration,
                      amount: item.amount,
                      transaction_type: item.transaction_type,
                      transaction_mode: item.transaction_mode,
                    })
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
