"""
Expense Analytics API
FastAPI backend serving analytics for the Goal Based Investing App.
Loads user IDs at startup; loads per-user transactions on demand.
"""

import os
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from analytics_engine import (
    load_user_ids,
    load_user_transactions,
    get_user_accounts,
    compute_monthly_cash_flow,
    compute_free_cash_flow,
    compute_sip_summary,
    compute_expense_breakdown,
    get_uncategorized_transactions,
    EXPENSE_BUCKET_MAP,
)
from ollama_service import categorize_transactions, check_ollama_status
from retirement_chat import chat_with_retirement_bot
from rag_service import index_documents, answer_finance_question
from training_store import save_user_correction, get_training_stats

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

app = FastAPI(title="Expense Analytics API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

CSV_PATH = os.path.join(os.path.dirname(__file__), "..", "Bank_Transations_30_04.csv")

# Lightweight list populated at startup
user_ids: list[int] = []

# Per-user cache: user_id -> DataFrame (loaded on first request)
user_cache: dict[int, "pd.DataFrame"] = {}


@app.on_event("startup")
async def startup():
    global user_ids
    print(f"Reading user IDs from {CSV_PATH}...")
    user_ids = load_user_ids(CSV_PATH)
    print(f"Found {len(user_ids)} unique users. Server ready — data loads per user on demand.")
    # Index NISM documents for RAG
    print("Indexing knowledge base documents...")
    index_documents()
    print("Knowledge base ready.")


def _get_user_df(user_id: int):
    """Return the cached DataFrame for a user, loading from CSV if needed."""
    if user_id not in user_ids:
        raise HTTPException(status_code=404, detail=f"User {user_id} not found")
    if user_id not in user_cache:
        print(f"Loading transactions for user {user_id}...")
        user_cache[user_id] = load_user_transactions(CSV_PATH, user_id)
        print(f"  → {len(user_cache[user_id])} transactions loaded")
    return user_cache[user_id]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/users")
async def list_users():
    """List all user IDs (dropdown source)."""
    return {"users": user_ids, "count": len(user_ids)}


@app.get("/api/users/{user_id}/accounts")
async def list_accounts(user_id: int):
    """List bank accounts for a user."""
    df = _get_user_df(user_id)
    accounts = get_user_accounts(df, user_id)
    return {"user_id": user_id, "accounts": accounts}


@app.get("/api/users/{user_id}/cash-flow")
async def cash_flow(user_id: int, account_id: str = Query(None)):
    """Monthly cash in/out with stats."""
    df = _get_user_df(user_id)
    result = compute_monthly_cash_flow(df, user_id, account_id)
    return {"user_id": user_id, "account_id": account_id, **result}


@app.get("/api/users/{user_id}/free-cash-flow")
async def free_cash_flow(user_id: int, account_id: str = Query(None)):
    """Free cash flow analysis with idle fund opportunities."""
    df = _get_user_df(user_id)
    result = compute_free_cash_flow(df, user_id, account_id)
    return {"user_id": user_id, "account_id": account_id, **result}


@app.get("/api/users/{user_id}/sip-summary")
async def sip_summary(user_id: int, account_id: str = Query(None)):
    """SIP and investment instalment summary."""
    df = _get_user_df(user_id)
    result = compute_sip_summary(df, user_id, account_id)
    return {"user_id": user_id, "account_id": account_id, **result}


@app.get("/api/users/{user_id}/expenses")
async def expenses(user_id: int, account_id: str = Query(None)):
    """Expense breakdown by category."""
    df = _get_user_df(user_id)
    result = compute_expense_breakdown(df, user_id, account_id)
    return {"user_id": user_id, "account_id": account_id, **result}


@app.get("/api/users/{user_id}/uncategorized")
async def uncategorized(user_id: int, account_id: str = Query(None),
                         limit: int = Query(50)):
    """Get uncategorized transactions for tagging."""
    df = _get_user_df(user_id)
    items = get_uncategorized_transactions(df, user_id, account_id, limit)
    return {"user_id": user_id, "account_id": account_id, "items": items,
            "count": len(items)}


@app.post("/api/users/{user_id}/categorize")
async def categorize(user_id: int, account_id: str = Query(None),
                      limit: int = Query(20)):
    """Use LLM to suggest categories for uncategorized transactions."""
    df = _get_user_df(user_id)
    items = get_uncategorized_transactions(df, user_id, account_id, limit)
    if not items:
        return {"suggestions": [], "message": "No uncategorized transactions found"}

    suggestions = await categorize_transactions(items)
    return {"user_id": user_id, "suggestions": suggestions}


@app.post("/api/transactions/{transaction_id}/tag")
async def tag_transaction(transaction_id: int, category: str = Query(...),
                           sub_category: str = Query("")):
    """Manually tag a transaction (updates in-memory cache)."""
    # Search across all cached user dataframes
    for uid, df in user_cache.items():
        mask = df["id"] == transaction_id
        if mask.sum() > 0:
            df.loc[mask, "category"] = category
            df.loc[mask, "sub_category"] = sub_category
            df.loc[mask, "expense_bucket"] = EXPENSE_BUCKET_MAP.get(category, "Uncategorized")
            return {"success": True, "transaction_id": transaction_id,
                    "category": category, "sub_category": sub_category}

    raise HTTPException(status_code=404, detail="Transaction not found")


@app.get("/api/ollama/status")
async def ollama_status():
    """Check Ollama connection status."""
    return await check_ollama_status()


# ---------------------------------------------------------------------------
# Save User Corrections (for training)
# ---------------------------------------------------------------------------

class CorrectionItem(BaseModel):
    transaction_id: int
    narration: str = ""
    amount: float = 0
    transaction_type: str = ""
    transaction_mode: str = ""
    ai_category: str = ""
    ai_sub_category: str = ""
    user_category: str
    user_sub_category: str = ""


class BulkSaveRequest(BaseModel):
    corrections: list[CorrectionItem]


@app.post("/api/users/{user_id}/save-corrections")
async def save_corrections(user_id: int, req: BulkSaveRequest):
    """
    Save user-edited categorizations. Updates in-memory data AND stores
    corrections for few-shot training of future AI categorizations.
    """
    saved = []
    for item in req.corrections:
        # Update in-memory transaction data
        for uid, df in user_cache.items():
            mask = df["id"] == item.transaction_id
            if mask.sum() > 0:
                df.loc[mask, "category"] = item.user_category
                df.loc[mask, "sub_category"] = item.user_sub_category
                df.loc[mask, "expense_bucket"] = EXPENSE_BUCKET_MAP.get(
                    item.user_category, "Uncategorized"
                )
                break

        # Save correction for training
        correction = save_user_correction(
            transaction_id=item.transaction_id,
            narration=item.narration,
            amount=item.amount,
            transaction_type=item.transaction_type,
            transaction_mode=item.transaction_mode,
            ai_category=item.ai_category,
            ai_sub_category=item.ai_sub_category,
            user_category=item.user_category,
            user_sub_category=item.user_sub_category,
            user_id=user_id,
        )
        saved.append(correction)

    return {
        "success": True,
        "saved_count": len(saved),
        "message": f"Saved {len(saved)} categorizations. AI will learn from your corrections.",
    }


@app.get("/api/training-stats")
async def training_stats():
    """Get stats about user training data."""
    return get_training_stats()


@app.get("/api/health")
async def health():
    """Health check."""
    return {
        "status": "ok",
        "total_users": len(user_ids),
        "cached_users": len(user_cache),
    }


# ---------------------------------------------------------------------------
# Retirement Chatbot
# ---------------------------------------------------------------------------

class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str

class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    monthly_expense: float
    passive_income_sources: list = []


@app.post("/api/users/{user_id}/retirement-chat")
async def retirement_chat(user_id: int, req: ChatRequest):
    """Chat with the retirement planning bot."""
    result = await chat_with_retirement_bot(
        messages=[m.dict() for m in req.messages],
        monthly_expense=req.monthly_expense,
        passive_income_sources=req.passive_income_sources,
    )
    return result


@app.get("/api/users/{user_id}/passive-income")
async def passive_income(user_id: int, account_id: str = Query(None)):
    """Detect recurring non-salary income from transaction history."""
    df = _get_user_df(user_id)
    from analytics_engine import detect_passive_income
    result = detect_passive_income(df, user_id, account_id)
    return {"user_id": user_id, **result}


@app.get("/api/users/{user_id}/latest-monthly-expense")
async def latest_monthly_expense(user_id: int, account_id: str = Query(None)):
    """Get the user's latest month total debit expense for the chatbot."""
    df = _get_user_df(user_id)
    result = compute_expense_breakdown(df, user_id, account_id)
    if result["monthly"] and len(result["monthly"]) > 0:
        # Get the latest full month (second to last if current month is partial)
        monthly = result["monthly"]
        latest = monthly[-2] if len(monthly) > 1 else monthly[-1]
        return {"month": latest["month"], "total_expense": latest["total"]}
    return {"month": None, "total_expense": 0}


# ---------------------------------------------------------------------------
# Personal Finance Q&A (RAG)
# ---------------------------------------------------------------------------

class FinanceQuestion(BaseModel):
    question: str


@app.post("/api/finance-qa")
async def finance_qa(req: FinanceQuestion):
    """Answer personal finance questions using the NISM knowledge base."""
    result = await answer_finance_question(req.question)
    return result
