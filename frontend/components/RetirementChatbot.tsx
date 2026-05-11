"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { api, ChatMessage, PassiveIncomeSource } from "@/lib/api";

interface Props {
  userId: number;
  accountId: string | null;
  onClose: () => void;
}

type Mode = "menu" | "retirement" | "finance_qa";

export default function RetirementChatbot({ userId, accountId, onClose }: Props) {
  const [mode, setMode] = useState<Mode>("menu");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [monthlyExpense, setMonthlyExpense] = useState(0);
  const [passiveSources, setPassiveSources] = useState<PassiveIncomeSource[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Fetch expense data on mount
  useEffect(() => {
    Promise.all([
      api.getLatestMonthlyExpense(userId, accountId ?? undefined),
      api.getPassiveIncome(userId, accountId ?? undefined),
    ]).then(([exp, inc]) => {
      setMonthlyExpense(exp.total_expense || 50000);
      setPassiveSources(inc.sources || []);
    }).catch(() => {});
  }, [userId, accountId]);

  const startRetirement = useCallback(async () => {
    setMode("retirement");
    setLoading(true);
    try {
      const result = await api.retirementChat(
        userId,
        [{ role: "user", content: "Hi, I want to plan for my retirement." }],
        monthlyExpense,
        passiveSources
      );
      setMessages([
        { role: "user", content: "Hi, I want to plan for my retirement." },
        { role: "assistant", content: result.reply },
      ]);
    } catch {
      setMessages([{ role: "assistant", content: "Sorry, couldn't start. Please try again." }]);
    }
    setLoading(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [userId, monthlyExpense, passiveSources, accountId]);

  const startFinanceQA = () => {
    setMode("finance_qa");
    setMessages([{
      role: "assistant",
      content: "Ask me any question about personal finance, investments, mutual funds, or financial planning. I'll answer based on NISM Investment Adviser knowledge base.",
    }]);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const newMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      if (mode === "retirement") {
        const result = await api.retirementChat(userId, newMessages, monthlyExpense, passiveSources);
        setMessages([...newMessages, { role: "assistant", content: result.reply }]);
      } else if (mode === "finance_qa") {
        const result = await api.financeQA(text);
        let reply = result.answer;
        if (result.sources && result.sources.length > 0) {
          const sourceNames = [...new Set(result.sources.map(s => s.source))];
          reply += "\n\n📚 *Sources: " + sourceNames.join(", ") + "*";
        }
        setMessages([...newMessages, { role: "assistant", content: reply }]);
      }
    } catch {
      setMessages([...newMessages, { role: "assistant", content: "Sorry, something went wrong. Please try again." }]);
    }
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const goBack = () => {
    setMode("menu");
    setMessages([]);
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
        <div className="flex items-center gap-2">
          {mode !== "menu" && (
            <button onClick={goBack} className="text-slate-400 hover:text-white mr-1">←</button>
          )}
          <span className="text-xl">{mode === "retirement" ? "🎯" : mode === "finance_qa" ? "📚" : "💬"}</span>
          <div>
            <h2 className="text-sm font-semibold text-white">
              {mode === "retirement" ? "Retirement Planner" : mode === "finance_qa" ? "Finance Q&A" : "Financial Assistant"}
            </h2>
            <p className="text-[10px] text-slate-400">Powered by AI</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-700 text-slate-400 hover:text-white"
        >
          ✕
        </button>
      </div>

      {/* Menu Mode */}
      {mode === "menu" && (
        <div className="flex-1 flex items-center justify-center px-6">
          <div className="w-full max-w-sm space-y-4">
            <div className="text-center mb-6">
              <p className="text-3xl mb-2">💬</p>
              <h2 className="text-lg font-semibold text-white">How can I help you?</h2>
              <p className="text-xs text-slate-400 mt-1">Choose an option below</p>
            </div>

            <button
              onClick={startFinanceQA}
              className="w-full bg-slate-800 border border-slate-600 rounded-xl p-4 text-left hover:border-blue-500 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">📚</span>
                <div>
                  <p className="text-sm font-medium text-white">Ask a Finance Question</p>
                  <p className="text-[10px] text-slate-400">Get answers from NISM knowledge base</p>
                </div>
              </div>
            </button>

            <button
              onClick={startRetirement}
              className="w-full bg-slate-800 border border-slate-600 rounded-xl p-4 text-left hover:border-purple-500 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">🎯</span>
                <div>
                  <p className="text-sm font-medium text-white">Plan Retirement Corpus</p>
                  <p className="text-[10px] text-slate-400">Calculate how much you need to retire</p>
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Chat Mode */}
      {mode !== "menu" && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white rounded-br-md"
                      : "bg-slate-800 text-slate-200 rounded-bl-md border border-slate-700"
                  }`}
                >
                  {msg.role === "assistant" ? <FormattedMessage content={msg.content} /> : msg.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-800 rounded-2xl rounded-bl-md px-4 py-3 border border-slate-700">
                  <div className="flex gap-1">
                    <div className="w-2 h-2 bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="px-4 py-3 bg-slate-800 border-t border-slate-700">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={mode === "finance_qa" ? "Ask a finance question..." : "Type your answer..."}
                disabled={loading}
                className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
              />
              <button
                onClick={sendMessage}
                disabled={loading || !input.trim()}
                className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium disabled:opacity-50 active:bg-blue-700"
              >
                Send
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const formatted = line.replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>');
        if (line.trim().startsWith("•") || line.trim().startsWith("-")) {
          return <div key={i} className="pl-2 text-slate-300" dangerouslySetInnerHTML={{ __html: formatted }} />;
        }
        if (/^[📊🎯💡📚]/.test(line.trim())) {
          return <div key={i} className="font-semibold text-white pt-1" dangerouslySetInnerHTML={{ __html: formatted }} />;
        }
        if (line.trim().startsWith("*") && line.trim().endsWith("*")) {
          return <div key={i} className="text-[10px] text-slate-500 italic" dangerouslySetInnerHTML={{ __html: line.replace(/\*/g, '') }} />;
        }
        return <div key={i} dangerouslySetInnerHTML={{ __html: formatted }} />;
      })}
    </div>
  );
}
