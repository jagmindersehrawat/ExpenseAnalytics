"""
Retirement Goal Chatbot — Pure LLM driven.
The LLM collects all parameters and outputs a PARAMS block when ready.
We parse it and compute the corpus.
"""

import httpx
import json
import re
from typing import Optional

#OLLAMA_URL = "http://localhost:11434"
#MODEL = "llama3.1:8b"

OLLAMA_URL = "http://localhost:11434"
MODEL = "llama3.1:8b"


def compute_retirement_corpus(
    monthly_expense: float,
    current_age: int,
    retirement_age: int,
    life_expectancy: int,
    inflation_rate: float = 0.06,
    post_retirement_return: float = 0.07,
    monthly_post_retire_income: float = 0.0,
    income_growth_rate: float = 0.05,
    lump_sum_at_retirement: float = 0.0,
) -> dict:
    annual_expense = monthly_expense * 12
    years_to_retire = retirement_age - current_age
    years_in_retirement = life_expectancy - retirement_age

    future_annual_expense = annual_expense * ((1 + inflation_rate) ** years_to_retire)
    future_annual_income = (monthly_post_retire_income * 12) * ((1 + income_growth_rate) ** years_to_retire)
    net_future_annual_expense = max(future_annual_expense - future_annual_income, 0)

    real_rate = (1 + post_retirement_return) / (1 + inflation_rate) - 1

    if real_rate == 0:
        gross_corpus = net_future_annual_expense * years_in_retirement
    else:
        pv_annuity = (1 - (1 + real_rate) ** (-years_in_retirement)) / real_rate
        gross_corpus = net_future_annual_expense * pv_annuity * (1 + real_rate)

    net_corpus = max(gross_corpus - lump_sum_at_retirement, 0)

    return {
        "monthly_expense": round(monthly_expense, 2),
        "annual_expense": round(annual_expense, 2),
        "current_age": current_age,
        "retirement_age": retirement_age,
        "life_expectancy": life_expectancy,
        "years_to_retire": years_to_retire,
        "years_in_retirement": years_in_retirement,
        "inflation_rate": inflation_rate,
        "post_retirement_return": post_retirement_return,
        "future_annual_expense": round(future_annual_expense, 2),
        "future_monthly_expense": round(future_annual_expense / 12, 2),
        "monthly_post_retire_income": round(monthly_post_retire_income, 2),
        "income_growth_rate": income_growth_rate,
        "future_annual_income": round(future_annual_income, 2),
        "net_future_annual_expense": round(net_future_annual_expense, 2),
        "lump_sum_at_retirement": round(lump_sum_at_retirement, 2),
        "gross_corpus": round(gross_corpus, 2),
        "net_corpus": round(net_corpus, 2),
        "retirement_corpus": round(net_corpus, 2),
    }


def _fmt(n: float) -> str:
    if n >= 10000000:
        return "₹%.2f Cr" % (n / 10000000)
    elif n >= 100000:
        return "₹%.2f L" % (n / 100000)
    elif n >= 1000:
        return "₹%s" % format(int(n), ",")
    else:
        return "₹%.0f" % n


SYSTEM_PROMPT = """You are an Indian financial advisor. Help the user calculate their retirement corpus.

User's monthly expense from bank data: ₹{monthly_expense}. {passive_income_context}

Collect these values (ask one at a time, 1-2 sentences max):
1. monthly_expense (confirm ₹{monthly_expense} or get new value)
2. current_age
3. retirement_age
4. inflation_rate (suggest 6%)
5. life_expectancy (suggest 85)
6. monthly_post_retire_income (pension/rent, 0 if none)
7. income_growth_rate (suggest 5%, skip if income=0)
8. lump_sum_at_retirement (gratuity/PF/inheritance, 0 if none)

Rules:
- 1-2 sentences only per reply
- Indian context: ₹, lakh, crore
- Number interpretation: 1.5L = 1.5 lakh = ₹1,50,000. 50K = ₹50,000. 1Cr = ₹1,00,00,000.
- When ALL values collected, end your message with exactly:
PARAMS:{{"monthly_expense":<num>,"current_age":<num>,"retirement_age":<num>,"inflation_rate":<decimal>,"life_expectancy":<num>,"monthly_post_retire_income":<num>,"income_growth_rate":<decimal>,"lump_sum_at_retirement":<num>}}
- All amounts in PARAMS must be in rupees (not lakhs). Example: 1.5L = 150000, 30 lakh = 3000000
- Do NOT calculate the corpus yourself"""


async def chat_with_retirement_bot(
    messages: list,
    monthly_expense: float,
    passive_income_sources: list = None,
) -> dict:
    sources = passive_income_sources or []

    # First message — fixed greeting
    if len(messages) <= 1:
        greeting = (
            "Namaste! I'll help you plan your retirement corpus. "
            "Your current monthly expense from your bank data is **₹%s**. "
            "Shall we use this, or would you like to use a different amount?"
        ) % format(int(monthly_expense), ",")
        return {"reply": greeting, "calculation": None}

    # Build context
    if sources:
        source_lines = ", ".join(["%s (₹%s/month)" % (s["label"], format(int(s["monthly_average"]), ",")) for s in sources])
        passive_context = "Detected recurring income: %s." % source_lines
    else:
        passive_context = ""

    system = SYSTEM_PROMPT.format(
        monthly_expense=format(int(monthly_expense), ","),
        passive_income_context=passive_context,
    )

    ollama_messages = [{"role": "system", "content": system}]
    for msg in messages:
        ollama_messages.append({"role": msg.get("role", "user"), "content": msg.get("content", "")})

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/chat",
                json={
                    "model": MODEL,
                    "messages": ollama_messages,
                    "stream": False,
                    "options": {"temperature": 0.2, "num_predict": 300},
                },
            )

            if response.status_code != 200:
                return {"reply": "Sorry, couldn't connect to AI. Please try again.", "calculation": None}

            result = response.json()
            reply = result.get("message", {}).get("content", "").strip()

            # Check for PARAMS block
            params = _extract_params(reply)
            if params:
                try:
                    corpus = compute_retirement_corpus(**params)
                    # Remove PARAMS line from reply
                    reply = re.sub(r'PARAMS:\{.*\}', '', reply).strip()
                    reply = re.sub(r'```.*?```', '', reply, flags=re.DOTALL).strip()
                    summary = _format_corpus_result(corpus)
                    reply = (reply + "\n\n" + summary) if reply else summary
                    return {"reply": reply, "calculation": corpus}
                except Exception as e:
                    return {"reply": reply + "\n\n⚠️ Calculation error: %s" % str(e), "calculation": None}

            # Clean any partial/malformed JSON the LLM might have produced
            reply = re.sub(r'PARAMS:\{.*', '', reply).strip()
            return {"reply": reply, "calculation": None}

    except httpx.ConnectError:
        return {"reply": "Cannot connect to Ollama. Is it running?", "calculation": None}
    except Exception as e:
        return {"reply": "Something went wrong: %s" % str(e), "calculation": None}


def _extract_params(text: str) -> Optional[dict]:
    """Extract PARAMS JSON from LLM response."""
    # Look for PARAMS:{...}
    m = re.search(r'PARAMS:\s*(\{[^}]+\})', text)
    if m:
        try:
            data = json.loads(m.group(1))
            return _validate(data)
        except json.JSONDecodeError:
            pass

    # Fallback: any JSON with monthly_expense key
    m = re.search(r'\{[^{}]*"monthly_expense"\s*:[^{}]*\}', text)
    if m:
        try:
            data = json.loads(m.group())
            return _validate(data)
        except json.JSONDecodeError:
            pass

    return None


def _validate(data: dict) -> Optional[dict]:
    required = ["monthly_expense", "current_age", "retirement_age", "life_expectancy"]
    for k in required:
        if k not in data:
            return None
    try:
        r = {
            "monthly_expense": float(data["monthly_expense"]),
            "current_age": int(data["current_age"]),
            "retirement_age": int(data["retirement_age"]),
            "life_expectancy": int(data["life_expectancy"]),
            "inflation_rate": float(data.get("inflation_rate") or 0.06),
            "monthly_post_retire_income": float(data.get("monthly_post_retire_income") or 0),
            "income_growth_rate": float(data.get("income_growth_rate") or 0.05),
            "lump_sum_at_retirement": float(data.get("lump_sum_at_retirement") or 0),
        }
        if r["inflation_rate"] > 1:
            r["inflation_rate"] /= 100
        if r["income_growth_rate"] > 1:
            r["income_growth_rate"] /= 100
        if r["current_age"] >= r["retirement_age"]:
            return None
        if r["retirement_age"] >= r["life_expectancy"]:
            return None
        if r["monthly_expense"] <= 0:
            return None
        return r
    except (ValueError, TypeError):
        return None


def _format_corpus_result(r: dict) -> str:
    lines = [
        "📊 **Your Retirement Corpus Calculation**\n",
        "**Inputs:**",
        "• Monthly expense: %s" % _fmt(r["monthly_expense"]),
        "• Current age: %d → Retirement age: %d → Life expectancy: %d" % (
            r["current_age"], r["retirement_age"], r["life_expectancy"]),
        "• Years to retirement: %d | Years in retirement: %d" % (
            r["years_to_retire"], r["years_in_retirement"]),
        "• Inflation: %.1f%% | Post-retirement return: %.1f%%" % (
            r["inflation_rate"] * 100, r["post_retirement_return"] * 100),
    ]
    if r["monthly_post_retire_income"] > 0:
        lines.append("• Post-retirement income: %s/month (growing at %.0f%% p.a.)" % (
            _fmt(r["monthly_post_retire_income"]), r["income_growth_rate"] * 100))
    if r["lump_sum_at_retirement"] > 0:
        lines.append("• Lump sum at retirement: %s" % _fmt(r["lump_sum_at_retirement"]))

    lines.append("")
    lines.append("**Projections at retirement:**")
    lines.append("• Monthly expense: **%s**" % _fmt(r["future_monthly_expense"]))
    lines.append("• Annual expense: **%s**" % _fmt(r["future_annual_expense"]))
    if r["future_annual_income"] > 0:
        lines.append("• Annual post-retirement income: **%s**" % _fmt(r["future_annual_income"]))
        lines.append("• Net annual shortfall: **%s**" % _fmt(r["net_future_annual_expense"]))

    lines.append("")
    lines.append("**Corpus:**")
    lines.append("• Gross corpus needed: **%s**" % _fmt(r["gross_corpus"]))
    if r["lump_sum_at_retirement"] > 0:
        lines.append("• Less lump sum: **- %s**" % _fmt(r["lump_sum_at_retirement"]))
    lines.append("")
    lines.append("🎯 **You Need to Build: %s**" % _fmt(r["net_corpus"]))
    lines.append("")
    lines.append("Would you like to recalculate with different assumptions?")
    return "\n".join(lines)
