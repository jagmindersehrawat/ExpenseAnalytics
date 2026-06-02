"""
Retirement Goal Chatbot — LLM with Tool Calling.
The LLM converses naturally and calls the corpus calculator tool when ready.
"""

import httpx
import json
from typing import Optional

from corpus_calculator import compute_retirement_corpus, TOOL_DEFINITION

OLLAMA_URL = "http://localhost:11434"
MODEL = "llama3.1:8b"


def _fmt(n: float) -> str:
    if n >= 10000000:
        return "₹%.2f Cr" % (n / 10000000)
    elif n >= 100000:
        return "₹%.2f L" % (n / 100000)
    elif n >= 1000:
        return "₹%s" % format(int(n), ",")
    else:
        return "₹%.0f" % n


SYSTEM_PROMPT = """You are an Indian financial advisor helping plan a retirement corpus.

User's monthly expense from bank data: ₹{monthly_expense}. {passive_income_context}

Your job: collect these values through natural conversation (1-2 sentences per reply):
1. monthly_expense — confirm ₹{monthly_expense} or get a different amount
2. current_age
3. retirement_age — age they STOP working (typically 55-65, NOT life expectancy)
4. inflation_rate — suggest 6% default
5. life_expectancy — how long they expect to LIVE (typically 80-90, suggest 85). Must be GREATER than retirement_age.
6. monthly_post_retire_income — pension/rent in today's value, 0 if none
7. income_growth_rate — suggest 5% default, skip if income is 0
8. lump_sum_at_retirement — gratuity/PF/inheritance, 0 if none

Rules:
- Keep replies to 1-2 sentences. Ask ONE thing at a time.
- retirement_age and life_expectancy are DIFFERENT. retirement_age is when you stop working. life_expectancy is when you expect to die. Always: retirement_age < life_expectancy.
- Indian context: ₹, lakh, crore. 1.5L = 1.5 lakh = 150000 rupees.
- All amounts passed to the tool must be in RUPEES (not lakhs). 1.5L = 150000, 30 lakh = 3000000.
- inflation_rate and income_growth_rate are decimals: 6% = 0.06, 5% = 0.05.
- Do NOT call the tool until you have confirmed ALL of: monthly_expense, current_age, retirement_age, life_expectancy, monthly_post_retire_income, and lump_sum_at_retirement.
- If you don't have all values yet, just ask the next question. Do NOT call the tool.
- Do NOT calculate anything yourself — only use the tool when ready."""


async def chat_with_retirement_bot(
    messages: list,
    monthly_expense: float,
    passive_income_sources: list = None,
) -> dict:
    sources = passive_income_sources or []

    # First message — fixed greeting (no LLM call needed)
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
            # Call Ollama with tools
            response = await client.post(
                f"{OLLAMA_URL}/api/chat",
                json={
                    "model": MODEL,
                    "messages": ollama_messages,
                    "tools": [TOOL_DEFINITION],
                    "stream": False,
                    "options": {"temperature": 0.2, "num_predict": 300},
                },
            )

            if response.status_code != 200:
                return {"reply": "Sorry, couldn't connect to AI. Please try again.", "calculation": None}

            result = response.json()
            message = result.get("message", {})
            reply = message.get("content", "").strip()
            tool_calls = message.get("tool_calls", [])

            # If LLM made a tool call, execute it
            if tool_calls:
                for tc in tool_calls:
                    fn = tc.get("function", {})
                    if fn.get("name") == "compute_retirement_corpus":
                        args = fn.get("arguments", {})
                        print("[RETIREMENT CHAT] Tool call with args: %s" % json.dumps(args))

                        # Validate and normalize args
                        try:
                            params = _normalize_params(args)
                            corpus_result = compute_retirement_corpus(**params)
                            summary = _format_corpus_result(corpus_result)

                            # Build final reply
                            if reply:
                                final_reply = reply + "\n\n" + summary
                            else:
                                final_reply = summary

                            return {"reply": final_reply, "calculation": corpus_result}
                        except Exception as e:
                            # Tool call failed (incomplete params) — retry without tools
                            print("[RETIREMENT CHAT] Tool call failed: %s. Retrying without tools." % str(e))
                            return await _chat_without_tools(ollama_messages)

            # No tool call — just return the conversational reply
            # But check if reply looks like raw JSON (LLM leaked tool call as text)
            if reply.startswith("{") or reply.startswith("["):
                print("[RETIREMENT CHAT] LLM leaked raw JSON. Retrying without tools.")
                return await _chat_without_tools(ollama_messages)

            return {"reply": reply or "Could you please provide that information?", "calculation": None}

    except httpx.ConnectError:
        return {"reply": "Cannot connect to Ollama. Is it running?", "calculation": None}
    except Exception as e:
        return {"reply": "Something went wrong: %s" % str(e), "calculation": None}


def _normalize_params(args: dict) -> dict:
    """Normalize and validate tool call arguments."""
    params = {
        "monthly_expense": float(args["monthly_expense"]),
        "current_age": int(args["current_age"]),
        "retirement_age": int(args["retirement_age"]),
        "life_expectancy": int(args["life_expectancy"]),
        "inflation_rate": float(args.get("inflation_rate") or 0.06),
        "monthly_post_retire_income": float(args.get("monthly_post_retire_income") or 0),
        "income_growth_rate": float(args.get("income_growth_rate") or 0.05),
        "lump_sum_at_retirement": float(args.get("lump_sum_at_retirement") or 0),
    }

    # Fix rates if given as percentages
    if params["inflation_rate"] > 1:
        params["inflation_rate"] /= 100
    if params["income_growth_rate"] > 1:
        params["income_growth_rate"] /= 100

    # Sanity checks
    if params["current_age"] >= params["retirement_age"]:
        raise ValueError("Current age must be less than retirement age")
    if params["retirement_age"] >= params["life_expectancy"]:
        raise ValueError("Retirement age must be less than life expectancy")
    if params["monthly_expense"] <= 0:
        raise ValueError("Monthly expense must be positive")

    return params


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


async def _chat_without_tools(ollama_messages: list) -> dict:
    """Retry the LLM call without tools so it just converses."""
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/chat",
                json={
                    "model": MODEL,
                    "messages": ollama_messages,
                    "stream": False,
                    "options": {"temperature": 0.2, "num_predict": 150},
                },
            )
            if response.status_code == 200:
                result = response.json()
                reply = result.get("message", {}).get("content", "").strip()
                # Clean any JSON that leaked
                if reply.startswith("{") or reply.startswith("["):
                    reply = "What is your current age?"
                return {"reply": reply or "Could you tell me your current age?", "calculation": None}
    except Exception:
        pass
    return {"reply": "Could you tell me your current age?", "calculation": None}
