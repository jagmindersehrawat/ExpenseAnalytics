"""
Retirement Corpus Calculator Service
Standalone calculation logic, exposed as a tool for LLM tool-calling.
"""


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
    """
    Calculate retirement corpus using annuity-due formula.

    Args:
        monthly_expense: Current monthly expense in ₹
        current_age: User's current age
        retirement_age: Age at which user wants to retire
        life_expectancy: Expected lifespan
        inflation_rate: Annual inflation (decimal, e.g. 0.06 for 6%)
        post_retirement_return: Expected return post-retirement (decimal)
        monthly_post_retire_income: Monthly income expected post-retirement (today's value)
        income_growth_rate: Annual growth rate for post-retirement income (decimal)
        lump_sum_at_retirement: One-time amount available at retirement (gratuity, PF, etc.)

    Returns:
        Dict with all computed values including net_corpus (the amount to build)
    """
    annual_expense = monthly_expense * 12
    years_to_retire = retirement_age - current_age
    years_in_retirement = life_expectancy - retirement_age

    # Future annual expense at retirement
    future_annual_expense = annual_expense * ((1 + inflation_rate) ** years_to_retire)

    # Future annual post-retirement income (grown at income_growth_rate)
    future_annual_income = (monthly_post_retire_income * 12) * ((1 + income_growth_rate) ** years_to_retire)

    # Net annual need
    net_future_annual_expense = max(future_annual_expense - future_annual_income, 0)

    # Real rate of return
    real_rate = (1 + post_retirement_return) / (1 + inflation_rate) - 1

    # Corpus via annuity-due formula
    if real_rate == 0:
        gross_corpus = net_future_annual_expense * years_in_retirement
    else:
        pv_annuity = (1 - (1 + real_rate) ** (-years_in_retirement)) / real_rate
        gross_corpus = net_future_annual_expense * pv_annuity * (1 + real_rate)

    # Subtract lump sum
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


# Tool definition for Ollama tool-calling
TOOL_DEFINITION = {
    "type": "function",
    "function": {
        "name": "compute_retirement_corpus",
        "description": "Calculate the retirement corpus needed. Call this ONLY when you have ALL required parameters from the user: monthly_expense, current_age, retirement_age, life_expectancy. Use 0 for optional params if user says none.",
        "parameters": {
            "type": "object",
            "properties": {
                "monthly_expense": {
                    "type": "number",
                    "description": "Current monthly expense in rupees. Example: 150000 for 1.5 lakh"
                },
                "current_age": {
                    "type": "integer",
                    "description": "User's current age"
                },
                "retirement_age": {
                    "type": "integer",
                    "description": "Age at which user wants to retire"
                },
                "life_expectancy": {
                    "type": "integer",
                    "description": "Expected lifespan (default 85 if user agrees)"
                },
                "inflation_rate": {
                    "type": "number",
                    "description": "Annual inflation as decimal. Default 0.06 (6%)"
                },
                "monthly_post_retire_income": {
                    "type": "number",
                    "description": "Monthly income post-retirement in today's rupees (pension, rent). 0 if none."
                },
                "income_growth_rate": {
                    "type": "number",
                    "description": "Annual growth rate for post-retirement income. Default 0.05 (5%)"
                },
                "lump_sum_at_retirement": {
                    "type": "number",
                    "description": "Lump sum available at retirement in rupees (gratuity, PF, inheritance). 0 if none."
                },
            },
            "required": ["monthly_expense", "current_age", "retirement_age", "life_expectancy"],
        },
    },
}
