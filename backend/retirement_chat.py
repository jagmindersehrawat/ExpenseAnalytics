"""
Retirement Goal Chatbot
State-machine driven conversation with passive income detection.
"""

import json
import re
from typing import Optional

OLLAMA_URL = "http://localhost:11434"
MODEL = "mistral-nemo:latest"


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

    # Step 1: Future annual expense
    future_annual_expense = annual_expense * ((1 + inflation_rate) ** years_to_retire)

    # Future annual post-retirement income (grown at income_growth_rate)
    future_annual_income = (monthly_post_retire_income * 12) * ((1 + income_growth_rate) ** years_to_retire)

    # Net annual need
    net_future_annual_expense = max(future_annual_expense - future_annual_income, 0)

    # Step 2: Real rate
    real_rate = (1 + post_retirement_return) / (1 + inflation_rate) - 1

    # Step 3: Corpus via annuity-due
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
        "real_rate": round(real_rate, 6),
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


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _extract_number(text: str) -> Optional[float]:
    text = text.strip().lower().replace(",", "").replace("₹", "").replace("rs.", "").replace("rs", "")
    m = re.search(r'([\d.]+)\s*(lakh|lac|l)\b', text)
    if m:
        return float(m.group(1)) * 100000
    m = re.search(r'([\d.]+)\s*(crore|cr)\b', text)
    if m:
        return float(m.group(1)) * 10000000
    m = re.search(r'([\d.]+)\s*k\b', text)
    if m:
        return float(m.group(1)) * 1000
    m = re.search(r'[\d.]+', text)
    if m:
        return float(m.group())
    return None


def _is_affirmative(text: str) -> bool:
    t = text.strip().lower()
    positives = [
        "yes", "yeah", "yep", "yup", "ok", "okay", "sure", "fine",
        "correct", "right", "that's fine", "thats fine", "go ahead",
        "proceed", "use that", "use this", "same", "keep it",
        "no change", "looks good", "good", "perfect", "agreed",
        "accept", "confirmed", "confirm", "let's go", "lets go",
        "sounds good", "works for me", "that works", "use it",
        "please proceed", "continue", "alright", "aight", "ya",
        "haan", "ha", "theek hai", "theek", "sahi hai", "sahi",
    ]
    for p in positives:
        if p in t:
            return True
    return False


def _is_negative(text: str) -> bool:
    t = text.strip().lower()
    if re.search(r'\d', t):
        return False
    negatives = [
        "no", "nah", "nope", "none", "nil", "nothing", "zero",
        "don't have", "dont have", "not expecting", "not any",
        "change", "different", "update", "modify", "not that",
        "wrong", "incorrect", "i want to", "let me",
        "i'll enter", "i will enter",
    ]
    for n in negatives:
        if n in t:
            return True
    return False


def _is_zero_or_none(text: str) -> bool:
    t = text.strip().lower()
    if t in ("0", "no", "none", "nil", "nothing", "zero", "na", "nahi", "nhi", "nah", "nope"):
        return True
    phrase_matches = [
        "don't have", "dont have", "not expecting", "not any",
        "no income", "no pension", "no lump", "nothing expected",
        "won't continue", "wont continue", "will stop", "not continue",
    ]
    for w in phrase_matches:
        if w in t:
            return True
    if re.match(r'^no\b', t) and not re.search(r'\d', t):
        return True
    return False


def _fmt(n: float) -> str:
    if n >= 10000000:
        return "₹%.2f Cr" % (n / 10000000)
    elif n >= 100000:
        return "₹%.2f L" % (n / 100000)
    elif n >= 1000:
        return "₹%s" % format(int(n), ",")
    else:
        return "₹%.0f" % n


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

async def chat_with_retirement_bot(
    messages: list,
    monthly_expense: float,
    passive_income_sources: list = None,
) -> dict:
    sources = passive_income_sources or []
    state = _derive_state(messages, monthly_expense, sources)
    # Debug: log the state
    user_msgs = [m["content"] for m in messages if m.get("role") == "user"]
    print("  [chat] %d messages, %d user msgs, step=%s" % (len(messages), len(user_msgs), state["step"]))
    print("  [chat] state: age=%s retire=%s inflation=%s life=%s" % (
        state.get("current_age"), state.get("retirement_age"),
        state.get("inflation_rate"), state.get("life_expectancy")))
    reply, calculation = _generate_response(state, monthly_expense, sources)
    return {"reply": reply, "calculation": calculation}


def _derive_state(messages: list, default_expense: float, passive_sources: list) -> dict:
    state = {
        "monthly_expense": None,
        "current_age": None,
        "retirement_age": None,
        "inflation_rate": None,
        "life_expectancy": None,
        "detected_passive_income": sum(s.get("monthly_average", 0) for s in passive_sources),
        "monthly_post_retire_income": None,
        "income_growth_rate": None,
        "lump_sum_at_retirement": None,
        "step": "ask_expense",
    }

    has_passive = state["detected_passive_income"] > 0

    user_messages = [m["content"] for m in messages if m.get("role") == "user"]
    answers = user_messages[1:]  # skip greeting
    idx = 0

    # --- monthly expense ---
    if idx >= len(answers):
        return state

    text = answers[idx]
    if _is_negative(text) and not _is_zero_or_none(text):
        num = _extract_number(text)
        if num and num > 100:
            state["monthly_expense"] = num
            idx += 1
        else:
            idx += 1
            if idx >= len(answers):
                state["step"] = "ask_expense_input"
                return state
            num = _extract_number(answers[idx])
            if num and num > 100:
                state["monthly_expense"] = num
                idx += 1
            else:
                state["step"] = "ask_expense_input"
                return state
    elif _is_affirmative(text):
        state["monthly_expense"] = default_expense
        idx += 1
    else:
        num = _extract_number(text)
        if num and num > 100:
            state["monthly_expense"] = num
        else:
            state["monthly_expense"] = default_expense
        idx += 1

    # --- current age ---
    if idx >= len(answers):
        state["step"] = "ask_age"
        return state
    num = _extract_number(answers[idx])
    if num and 15 <= num <= 100:
        state["current_age"] = int(num)
        idx += 1
    else:
        state["step"] = "ask_age"
        return state

    # --- retirement age ---
    if idx >= len(answers):
        state["step"] = "ask_retire_age"
        return state
    num = _extract_number(answers[idx])
    if num and num > state["current_age"]:
        state["retirement_age"] = int(num)
        idx += 1
    else:
        state["step"] = "ask_retire_age"
        return state

    # --- inflation ---
    if idx >= len(answers):
        state["step"] = "ask_inflation"
        return state
    text = answers[idx]
    if _is_affirmative(text):
        state["inflation_rate"] = 0.06
    else:
        num = _extract_number(text)
        if num:
            rate = num / 100 if num > 1 else num
            state["inflation_rate"] = max(0.01, min(rate, 0.20))
        else:
            state["inflation_rate"] = 0.06
    idx += 1

    # --- life expectancy ---
    if idx >= len(answers):
        state["step"] = "ask_life"
        return state
    text = answers[idx]
    num = _extract_number(text)
    if num and num > state["retirement_age"]:
        state["life_expectancy"] = int(num)
        idx += 1
    elif _is_affirmative(text):
        # User accepted the suggested default of 85
        state["life_expectancy"] = 85
        idx += 1
    else:
        state["step"] = "ask_life"
        return state

    # --- passive income confirmation (only if detected) ---
    if has_passive:
        if idx >= len(answers):
            state["step"] = "ask_passive_confirm"
            return state
        text = answers[idx]
        if _is_zero_or_none(text):
            state["monthly_post_retire_income"] = 0
            state["income_growth_rate"] = 0.05
            idx += 1
        elif _is_affirmative(text):
            state["monthly_post_retire_income"] = state["detected_passive_income"]
            idx += 1
            # --- income growth rate ---
            if idx >= len(answers):
                state["step"] = "ask_income_growth"
                return state
            text = answers[idx]
            if _is_affirmative(text):
                state["income_growth_rate"] = 0.05
            else:
                num = _extract_number(text)
                if num:
                    rate = num / 100 if num > 1 else num
                    state["income_growth_rate"] = max(0.0, min(rate, 0.20))
                else:
                    state["income_growth_rate"] = 0.05
            idx += 1
        else:
            # They gave a different number
            num = _extract_number(text)
            if num and num > 0:
                state["monthly_post_retire_income"] = num
            else:
                state["monthly_post_retire_income"] = state["detected_passive_income"]
            idx += 1
            # --- income growth rate ---
            if idx >= len(answers):
                state["step"] = "ask_income_growth"
                return state
            text = answers[idx]
            if _is_affirmative(text):
                state["income_growth_rate"] = 0.05
            else:
                num = _extract_number(text)
                if num:
                    rate = num / 100 if num > 1 else num
                    state["income_growth_rate"] = max(0.0, min(rate, 0.20))
                else:
                    state["income_growth_rate"] = 0.05
            idx += 1
    else:
        # No passive income detected — ask if they have any
        if idx >= len(answers):
            state["step"] = "ask_post_retire_income"
            return state
        text = answers[idx]
        if _is_zero_or_none(text):
            state["monthly_post_retire_income"] = 0
            state["income_growth_rate"] = 0.05
            idx += 1
        else:
            num = _extract_number(text)
            state["monthly_post_retire_income"] = num if num and num > 0 else 0
            idx += 1
            if state["monthly_post_retire_income"] > 0:
                # --- income growth rate ---
                if idx >= len(answers):
                    state["step"] = "ask_income_growth"
                    return state
                text = answers[idx]
                if _is_affirmative(text):
                    state["income_growth_rate"] = 0.05
                else:
                    num = _extract_number(text)
                    if num:
                        rate = num / 100 if num > 1 else num
                        state["income_growth_rate"] = max(0.0, min(rate, 0.20))
                    else:
                        state["income_growth_rate"] = 0.05
                idx += 1
            else:
                state["income_growth_rate"] = 0.05

    # --- lump sum ---
    if idx >= len(answers):
        state["step"] = "ask_lump_sum"
        return state
    text = answers[idx]
    if _is_zero_or_none(text):
        state["lump_sum_at_retirement"] = 0
    else:
        num = _extract_number(text)
        state["lump_sum_at_retirement"] = num if num and num > 0 else 0
    idx += 1

    state["step"] = "done"

    # --- recalculate ---
    if idx < len(answers):
        text = answers[idx].lower()
        if any(w in text for w in ["recalculate", "again", "change", "different", "redo", "new", "yes"]):
            return {
                "monthly_expense": None, "current_age": None,
                "retirement_age": None, "inflation_rate": None,
                "life_expectancy": None, "detected_passive_income": state["detected_passive_income"],
                "monthly_post_retire_income": None, "income_growth_rate": None,
                "lump_sum_at_retirement": None, "step": "ask_expense",
            }

    return state


def _generate_response(state: dict, default_expense: float, passive_sources: list) -> tuple:
    step = state["step"]
    calculation = None

    if step == "ask_expense":
        reply = (
            "👋 Hi! I'm your retirement planning assistant. Let's figure out how much "
            "you'll need for a comfortable retirement.\n\n"
            "Based on your recent transactions, your current monthly expense is "
            "**%s**.\n\n"
            "Would you like to use this amount, or enter a different figure?"
        ) % _fmt(default_expense)

    elif step == "ask_expense_input":
        reply = "No problem! Please enter the monthly expense amount you'd like to use for planning."

    elif step == "ask_age":
        reply = (
            "Great, we'll use **%s** as your monthly expense. ✅\n\n"
            "Now, what is your **current age**?"
        ) % _fmt(state["monthly_expense"])

    elif step == "ask_retire_age":
        reply = (
            "Got it, you're **%d years old**. ✅\n\n"
            "At what **age do you wish to retire**?"
        ) % state["current_age"]

    elif step == "ask_inflation":
        reply = (
            "Retiring at **age %d** — that gives you **%d years** to build your corpus. ✅\n\n"
            "I'll use **6%% inflation** to project your future expenses. "
            "Would you like to keep 6%%, or enter a different rate?"
        ) % (state["retirement_age"], state["retirement_age"] - state["current_age"])

    elif step == "ask_life":
        rate_pct = state["inflation_rate"] * 100
        reply = (
            "Using **%.1f%% inflation**. ✅\n\n"
            "What **life expectancy** should we plan for? "
            "(A common choice is 85 years)"
        ) % rate_pct

    elif step == "ask_passive_confirm":
        # We detected passive income — present it
        source_lines = []
        for s in passive_sources:
            source_lines.append("• **%s**: %s/month (seen in %d of %d months)" % (
                s["label"], _fmt(s["monthly_average"]),
                s["months_present"], s["total_months"]))
        sources_text = "\n".join(source_lines)
        total = state["detected_passive_income"]
        reply = (
            "Planning until age **%d**. ✅\n\n"
            "📌 I noticed you have recurring income beyond salary:\n\n"
            "%s\n\n"
            "**Total: %s/month**\n\n"
            "Do you expect this income to **continue post-retirement**? "
            "Say **yes** to use this amount, enter a different figure, or **no** if it won't continue."
        ) % (state["life_expectancy"], sources_text, _fmt(total))

    elif step == "ask_income_growth":
        income = state["monthly_post_retire_income"]
        reply = (
            "Noted — **%s/month** post-retirement income. ✅\n\n"
            "I'll assume this income grows at **5%% per year** until retirement. "
            "Would you like to keep 5%%, or enter a different growth rate?"
        ) % _fmt(income)

    elif step == "ask_post_retire_income":
        reply = (
            "Planning until age **%d**. ✅\n\n"
            "Do you expect any **monthly income after retirement**? "
            "This could be rental income, pension, annuity payouts, etc.\n\n"
            "Enter the monthly amount (in today's value), or say **no** if none."
        ) % state["life_expectancy"]

    elif step == "ask_lump_sum":
        if state["monthly_post_retire_income"] and state["monthly_post_retire_income"] > 0:
            growth_pct = (state.get("income_growth_rate") or 0.05) * 100
            income_note = "Post-retirement income: **%s/month** (growing at %.0f%% p.a.). ✅" % (
                _fmt(state["monthly_post_retire_income"]), growth_pct)
        else:
            income_note = "No post-retirement income. ✅"
        reply = (
            "%s\n\n"
            "Will you have any **lump sum available at retirement**? "
            "This could be gratuity, provident fund, inheritance, matured investments, etc.\n\n"
            "Enter the expected amount, or say **no** if none."
        ) % income_note

    elif step == "done":
        try:
            result = compute_retirement_corpus(
                monthly_expense=state["monthly_expense"],
                current_age=state["current_age"],
                retirement_age=state["retirement_age"],
                life_expectancy=state["life_expectancy"],
                inflation_rate=state["inflation_rate"],
                monthly_post_retire_income=state["monthly_post_retire_income"] or 0,
                income_growth_rate=state.get("income_growth_rate") or 0.05,
                lump_sum_at_retirement=state["lump_sum_at_retirement"] or 0,
            )
            calculation = result
            reply = _format_corpus_result(result)
        except Exception as e:
            reply = "Something went wrong: %s. Let's try again." % str(e)

    else:
        reply = "I'm not sure what happened. Let's start over — what's your monthly expense?"

    return reply, calculation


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
    lines.append("**Corpus Calculation:**")
    lines.append("• Gross corpus needed: **%s**" % _fmt(r["gross_corpus"]))

    if r["lump_sum_at_retirement"] > 0:
        lines.append("• Less lump sum available: **- %s**" % _fmt(r["lump_sum_at_retirement"]))

    lines.append("")
    lines.append("🎯 **You Need to Build: %s**" % _fmt(r["net_corpus"]))
    lines.append("")
    lines.append(
        "This is the corpus you need to accumulate by age %d to sustain your lifestyle until age %d." % (
            r["retirement_age"], r["life_expectancy"]))
    lines.append("")
    lines.append("Would you like to recalculate with different assumptions?")

    return "\n".join(lines)
