"use client";

import { useEffect, useState } from "react";
import { api, Account } from "@/lib/api";
import Dashboard from "@/components/Dashboard";
import RetirementChatbot from "@/components/RetirementChatbot";

export default function Home() {
  const [users, setUsers] = useState<number[]>([]);
  const [selectedUser, setSelectedUser] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingUser, setLoadingUser] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Fetch user list on mount
  useEffect(() => {
    api.getUsers().then((data) => {
      setUsers(data.users);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // When a user is selected, load their accounts
  useEffect(() => {
    if (!selectedUser) return;
    setLoadingUser(true);
    setAccounts([]);
    setSelectedAccount(null);
    api.getAccounts(selectedUser).then((data) => {
      setAccounts(data.accounts);
      setLoadingUser(false);
    }).catch(() => setLoadingUser(false));
  }, [selectedUser]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  // No user selected yet — show selection screen
  if (!selectedUser) {
    return (
      <div className="min-h-screen flex flex-col">
        <header className="bg-slate-900/95 backdrop-blur border-b border-slate-700/50 px-4 py-3">
          <h1 className="text-lg font-semibold text-white">💰 Expense Analytics</h1>
          <p className="text-xs text-slate-400 mt-0.5">Goal Based Investing</p>
        </header>
        <div className="flex-1 flex items-center justify-center px-6">
          <div className="w-full max-w-sm">
            <div className="text-center mb-6">
              <p className="text-4xl mb-3">👤</p>
              <h2 className="text-lg font-semibold text-white">Select Your Account</h2>
              <p className="text-xs text-slate-400 mt-1">
                Choose your user ID to view your expense analytics
              </p>
            </div>
            <select
              value=""
              onChange={(e) => setSelectedUser(Number(e.target.value))}
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
            >
              <option value="" disabled>
                Select user ID...
              </option>
              {users.map((u) => (
                <option key={u} value={u}>
                  User {u}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-600 text-center mt-3">
              {users.length} users available
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-20">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-slate-900/95 backdrop-blur border-b border-slate-700/50 px-4 py-3">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold text-white">💰 Expense Analytics</h1>
            <p className="text-xs text-slate-400 mt-0.5">Goal Based Investing</p>
          </div>
          <button
            onClick={() => {
              setSelectedUser(null);
              setAccounts([]);
              setSelectedAccount(null);
            }}
            className="text-xs text-blue-400 bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5"
          >
            Switch User
          </button>
        </div>
      </header>

      {/* User & Account Selector */}
      <div className="px-4 pt-3 pb-1">
        <div className="flex items-center gap-2 mb-2">
          <select
            value={selectedUser}
            onChange={(e) => setSelectedUser(Number(e.target.value))}
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {users.map((u) => (
              <option key={u} value={u}>
                User {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading indicator for user data */}
      {loadingUser && (
        <div className="flex items-center justify-center py-10">
          <div className="text-center">
            <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-slate-400">Loading transactions for User {selectedUser}...</p>
          </div>
        </div>
      )}

      {/* Account Tabs */}
      {!loadingUser && accounts.length > 0 && (
        <div className="px-4 pb-2">
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            <button
              onClick={() => setSelectedAccount(null)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                selectedAccount === null
                  ? "bg-blue-600 text-white"
                  : "bg-slate-800 text-slate-400 border border-slate-600"
              }`}
            >
              All Accounts
            </button>
            {accounts.map((acc) => (
              <button
                key={acc.account_id}
                onClick={() => setSelectedAccount(acc.account_id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  selectedAccount === acc.account_id
                    ? "bg-blue-600 text-white"
                    : "bg-slate-800 text-slate-400 border border-slate-600"
                }`}
              >
                {acc.bank} ({acc.transaction_count})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Dashboard */}
      {!loadingUser && selectedUser && (
        <Dashboard
          userId={selectedUser}
          accountId={selectedAccount}
          bankName={
            selectedAccount
              ? accounts.find((a) => a.account_id === selectedAccount)?.bank ?? "Bank"
              : "All Accounts"
          }
        />
      )}

      {/* Retirement Planner FAB — pinned bottom-right of the app column */}
      {!chatOpen && (
        <div className="sticky bottom-6 z-50 flex justify-end px-4 pointer-events-none" style={{ marginTop: "-3.5rem" }}>
          <button
            onClick={() => setChatOpen(true)}
            className="w-14 h-14 bg-gradient-to-br from-blue-600 to-purple-600 rounded-full shadow-lg shadow-blue-900/40 flex items-center justify-center text-2xl active:scale-95 transition-transform pointer-events-auto"
            title="Retirement Planner"
          >
            🎯
          </button>
        </div>
      )}

      {/* Chatbot Overlay */}
      {chatOpen && selectedUser && (
        <RetirementChatbot
          userId={selectedUser}
          accountId={selectedAccount}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
}
