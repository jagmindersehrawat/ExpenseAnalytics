"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { api, ChatMessage, PassiveIncomeSource } from "@/lib/api";

interface Props {
  userId: number;
  accountId: string | null;
  onClose: () => void;
}

export default function RetirementChatbot({ userId, accountId, onClose }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [monthlyExpense, setMonthlyExpense] = useState(0);
  const [passiveSources, setPassiveSources] = useState<PassiveIncomeSource[]>([]);
  const [initializing, setInitializing] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // On mount: fetch latest monthly expense + passive income, then kick off
  const initChat = useCallback(async () => {
    try {
      const [expData, incData] = await Promise.all([
        api.getLatestMonthlyExpense(userId, accountId ?? undefined),
        api.getPassiveIncome(userId, accountId ?? undefined),
      ]);
      const expense = expData.total_expense || 50000;
      setMonthlyExpense(expense);
      const sources = incData.sources || [];
      setPassiveSources(sources);

      setLoading(true);
      const result = await api.retirementChat(
        userId,
        [{ role: "user", content: "Hi, I want to plan for my retirement." }],
        expense,
        sources
      );
      setMessages([
        { role: "user", content: "Hi, I want to plan for my retirement." },
        { role: "assistant", content: result.reply },
      ]);
    } catch {
      setMessages([
        {
          role: "assistant",
          content: "Hi! I'm your retirement planning assistant. I couldn't fetch your expense data, but let's start anyway. What's your approximate monthly expense?",
        },
      ]);
    }
    setLoading(false);
    setInitializing(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [userId, accountId]);

  useEffect(() => {
    initChat();
  }, [initChat]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const newMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      const result = await api.retirementChat(userId, newMessages, monthlyExpense, passiveSources);
      setMessages([...newMessages, { role: "assistant", content: result.reply }]);
    } catch {
      setMessages([
        ...newMessages,
        { role: "assistant", content: "Sorry, something went wrong. Please try again." },
      ]);
    }
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <span className="text-xl">🎯</span>
          <div>
            <h2 className="text-sm font-semibold text-white">Retirement Planner</h2>
            <p className="text-[10px] text-slate-400">Powered by Mistral AI</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-700 text-slate-400 hover:text-white transition-colors"
        >
          ✕
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {initializing && (
          <div className="flex justify-center py-10">
            <div className="text-center">
              <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs text-slate-400">Setting up your retirement planner...</p>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-blue-600 text-white rounded-br-md"
                  : "bg-slate-800 text-slate-200 rounded-bl-md border border-slate-700"
              }`}
            >
              {msg.role === "assistant" ? (
                <FormattedMessage content={msg.content} />
              ) : (
                msg.content
              )}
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
            placeholder="Type your answer..."
            disabled={loading || initializing}
            className="flex-1 bg-slate-700 border border-slate-600 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
          />
          <button
            onClick={sendMessage}
            disabled={loading || initializing || !input.trim()}
            className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium disabled:opacity-50 active:bg-blue-700 transition-colors"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

/** Render assistant messages with basic markdown-like formatting */
function FormattedMessage({ content }: { content: string }) {
  // Split by lines and render with basic formatting
  const lines = content.split("\n");

  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;

        // Bold: **text**
        const formatted = line.replace(
          /\*\*(.*?)\*\*/g,
          '<strong class="text-white font-semibold">$1</strong>'
        );

        // Bullet points
        if (line.trim().startsWith("•") || line.trim().startsWith("-")) {
          return (
            <div
              key={i}
              className="pl-2 text-slate-300"
              dangerouslySetInnerHTML={{ __html: formatted }}
            />
          );
        }

        // Headers (emoji prefix lines)
        if (/^[📊🎯💡]/.test(line.trim())) {
          return (
            <div
              key={i}
              className="font-semibold text-white pt-1"
              dangerouslySetInnerHTML={{ __html: formatted }}
            />
          );
        }

        return (
          <div
            key={i}
            dangerouslySetInnerHTML={{ __html: formatted }}
          />
        );
      })}
    </div>
  );
}
