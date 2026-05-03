"""
Expense Analytics Engine
Processes bank transactions to produce cash flow analytics, SIP detection,
expense categorization, and free cash flow analysis.
"""

import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from collections import Counter
import re


# ---------------------------------------------------------------------------
# Category mapping: maps (category, sub_category) to high-level buckets
# ---------------------------------------------------------------------------

INCOME_CATEGORIES = {
    "Salary", "Bank Account Interest", "Dividend", "Cashback", "Refund",
    "Tax Refund", "Pension", "Government Welfare", "Government Welfare Credit",
    "Rent Credit", "Merchant Credit", "Transfers(P2P) Credit",
    "Investment Credit", "Loan Credit", "Insurance Credit",
    "Credit Card Bill Bounce Credit", "EMI Bounce Credit",
    "Account Verification Inward", "Credit Reversal",
    "Bank Charges Refund", "Cash Deposit",
}

INVESTMENT_CATEGORIES = {
    "Investment Debit", "Investment Credit",
}

INVESTMENT_SUB_CATEGORIES = {
    "Equities & Mutual Funds", "Equities & Mutual Funds Credit",
    "Fixed Deposit In", "Fixed Deposit Out", "Gold", "Scheme",
}

SIP_NARRATION_PATTERNS = [
    r"SIP",
    r"MUTUAL\s*FUND",
    r"BSE\s*(LIMITED|STAR|MF)",
    r"NSE\s*MF",
    r"MF\s*REDEMPTION",
    r"MF\s*PURCHASE",
    r"NBSM",
    r"BSESTARMF",
    r"KFINTECH",
    r"CAMS",
    r"FRANKLIN\s*TEMPLETON",
    r"AXIS\s*MUTUAL",
    r"LIC\s*MF",
    r"HDFC\s*MF",
    r"ICICI\s*PRUDENTIAL",
    r"SBI\s*MF",
    r"KOTAK\s*MF",
    r"NIPPON",
    r"MIRAE",
    r"PARAG\s*PARIKH",
    r"PPFAS",
    r"MOTILAL\s*OSWAL",
    r"TATA\s*MF",
    r"UTI\s*MF",
    r"DSP\s*MF",
    r"ADITYA\s*BIRLA",
    r"SUNDARAM\s*MF",
    r"QUANT\s*MF",
]

EXPENSE_BUCKET_MAP = {
    # Living Essentials
    "Grocery": "Living Essentials",
    "Utility Bills": "Living Essentials",
    "Fuel": "Living Essentials",
    "Rent Debit": "Living Essentials",
    "Medical": "Living Essentials",
    "Personal Care": "Living Essentials",
    # Food & Lifestyle
    "Food & Drinks": "Food & Lifestyle",
    "Entertainment": "Food & Lifestyle",
    "Alcohol": "Food & Lifestyle",
    "Gaming/Gambling": "Food & Lifestyle",
    "Shopping": "Food & Lifestyle",
    "Home Improvement": "Food & Lifestyle",
    "Subscriptions": "Food & Lifestyle",
    # Travel
    "Travel & Transport": "Travel",
    # Education
    "Education": "Education",
    # Financial Obligations
    "Loan Debit": "Financial Obligations",
    "Credit Card Bill": "Financial Obligations",
    "Insurance Debit": "Financial Obligations",
    "EMI Bounce Debit": "Financial Obligations",
    "Credit Card Bill Bounce Debit": "Financial Obligations",
    "Penalty": "Financial Obligations",
    # Tax
    "Tax": "Tax",
    # Banking
    "Bank Charges": "Banking",
    "Bounced Cheque": "Banking",
    "Account Verification": "Banking",
    # Transfers
    "Self Transfer": "Transfers",
    "Transfers(P2P) Debit": "Transfers",
    "Transfers(P2P) Credit": "Transfers",
    "Wallet Transfer": "Transfers",
    "Merchant Debit": "Transfers",
    "Merchant Credit": "Transfers",
    "Cash Withdrawal": "Transfers",
    "Cash Deposit": "Transfers",
    # Investments
    "Investment Debit": "Investments",
    "Investment Credit": "Investments",
    # Income (for CREDIT-side bucketing)
    "Salary": "Income",
    "Bank Account Interest": "Income",
    "Dividend": "Income",
    "Cashback": "Income",
    "Refund": "Income",
    "Tax Refund": "Income",
    "Pension": "Income",
    "Government Welfare": "Income",
    "Government Welfare Credit": "Income",
    "Rent Credit": "Income",
    "Loan Credit": "Income",
    "Insurance Credit": "Income",
    "Credit Card Bill Bounce Credit": "Income",
    "EMI Bounce Credit": "Income",
    "Account Verification Inward": "Income",
    "Credit Reversal": "Income",
    "Bank Charges Refund": "Income",
}

# ---------------------------------------------------------------------------
# Merchant-name keyword rules for auto-classifying uncategorized transactions.
# Checked against the uppercased merchantName from the JSON merchants column.
# Order matters — first match wins.
# ---------------------------------------------------------------------------
MERCHANT_KEYWORD_RULES = [
    # Food & Drinks
    (["SWIGGY", "ZOMATO", "DOMINOS", "PIZZA", "KFC", "MCDONALDS", "BURGER KING",
      "STARBUCKS", "DUNKIN", "BARBEQUE", "BIRYANI", "FOOD"],
     "Food & Drinks", "Ordering In"),
    # Grocery
    (["BIGBASKET", "BLINKIT", "ZEPTO", "DMART", "GROFERS", "JIOMART",
      "INSTAMART", "DUNZO", "NATURE.*BASKET"],
     "Grocery", "Grocery Purchase"),
    # Investments — mutual funds / stocks
    (["ZERODHA", "GROWW", "UPSTOX", "KITE", "COIN", "BSE", "NSE",
      "MUTUAL", "SIP", "NBSM", "BSESTARMF", "KFINTECH", "CAMS",
      "FRANKLIN TEMPLETON", "AXIS MUTUAL", "LIC MF", "HDFC MF",
      "ICICI PRUDENTIAL", "SBI MF", "KOTAK MF", "NIPPON", "MIRAE",
      "PARAG PARIKH", "PPFAS", "MOTILAL OSWAL", "TATA MF", "UTI MF",
      "DSP MF", "ADITYA BIRLA", "SUNDARAM MF", "QUANT MF",
      "FINVASIA", "ANGEL", "5PAISA", "INDMONEY", "INDSTOCKS",
      "MSTOCK", "DHAN"],
     "Investment Debit", "Equities & Mutual Funds"),
    # Insurance
    (["LIC", "HDFC LIFE", "ICICI PRU", "MAX LIFE", "BAJAJ ALLIANZ",
      "TATA AIA", "SBI LIFE", "STAR HEALTH", "CARE HEALTH",
      "INSURANCE", "POLICY.*BAZAAR", "ACKO", "DIGIT"],
     "Insurance Debit", "Insurance Premium Paid"),
    # Subscriptions
    (["NETFLIX", "SPOTIFY", "HOTSTAR", "DISNEY", "PRIME VIDEO",
      "YOUTUBE", "APPLE", "GOOGLE PLAY", "CHATGPT", "OPENAI",
      "NOTION", "CANVA", "ADOBE", "MICROSOFT", "GITHUB",
      "DROPBOX", "ICLOUD", "LINKEDIN"],
     "Subscriptions", "Streaming Services"),
    # Telecom / Utility
    (["AIRTEL", "JIO", "VODAFONE", "VI ", "BSNL", "MTNL",
      "TATA PLAY", "TATASKY", "DISH TV", "D2H"],
     "Utility Bills", "Phone & Internet Bill"),
    (["ELECTRICITY", "BESCOM", "MSEDCL", "TATA POWER", "ADANI GAS",
      "MAHANAGAR GAS", "TORRENT POWER", "CESC"],
     "Utility Bills", "Electricity Bill"),
    (["WATER", "BWSSB"], "Utility Bills", "Other Utility Bill"),
    # Travel
    (["IRCTC", "TRAIN", "RAILWAY"], "Travel & Transport", "Train"),
    (["UBER", "OLA", "RAPIDO", "NAMMA YATRI"], "Travel & Transport", "Cab"),
    (["MAKEMYTRIP", "GOIBIBO", "CLEARTRIP", "YATRA", "EASEMYTRIP",
      "FLIGHT", "INDIGO", "SPICEJET", "AIR INDIA", "VISTARA", "AKASA"],
     "Travel & Transport", "Flight"),
    (["REDBUS", "ABHIBUS"], "Travel & Transport", "Bus"),
    (["FASTAG", "TOLL", "NHAI"], "Travel & Transport", "Tolls"),
    # Fuel
    (["PETROL", "DIESEL", "HP PETROL", "BPCL", "IOCL", "INDIAN OIL",
      "BHARAT PETROLEUM", "SHELL", "RELIANCE PETRO"],
     "Fuel", "Fuel"),
    # Shopping
    (["AMAZON", "FLIPKART", "MYNTRA", "AJIO", "MEESHO", "NYKAA",
      "TATA CLIQ", "SNAPDEAL", "SHOPSY"],
     "Shopping", "Apparel"),
    # Gaming
    (["DREAM11", "MPL", "WINZO", "RUMMY", "POKERBAAZI", "MY11CIRCLE",
      "GAMESKRAFT"],
     "Gaming/Gambling", "Gaming/Gambling"),
    # Medical
    (["APOLLO", "MEDPLUS", "PHARMEASY", "NETMEDS", "1MG", "TATA 1MG",
      "HOSPITAL", "CLINIC", "DIAGNOSTIC", "PATHOLOGY"],
     "Medical", "Pharmacy"),
    # Education
    (["SCHOOL", "COLLEGE", "UNIVERSITY", "UDEMY", "COURSERA",
      "UNACADEMY", "BYJU", "UPGRAD", "EDUCATION"],
     "Education", "Education"),
    # Rent
    (["RENT"], "Rent Debit", "Rent Debit"),
    # Salary (credit side)
    (["SALARY", "SAL CR", "SAL-"], "Salary", "Monthly Salary"),
    # Credit card / loan payments
    (["CRED"], "Credit Card Bill", "Credit Card Bill"),
    # P2P via known apps
    (["PAYTM", "PHONEPE", "GPAY", "GOOGLE PAY"],
     "Transfers(P2P) Debit", "P2P Outward"),
    # Bank charges
    (["SMS ALERT", "CHRGS", "ANNUAL FEE", "MAINTENANCE"],
     "Bank Charges", "Other Fees"),
]


def load_user_ids(csv_path: str) -> list:
    """Quickly read only the user_id column to get unique IDs without loading full CSV."""
    df = pd.read_csv(csv_path, usecols=["user_id"], low_memory=False)
    return sorted(df["user_id"].dropna().unique().tolist())


def load_user_transactions(csv_path: str, user_id: int) -> pd.DataFrame:
    """Load and clean transactions for a single user from the CSV."""
    # Read full CSV but immediately filter to the requested user
    df = pd.read_csv(csv_path, low_memory=False)
    df = df[df["user_id"] == user_id].copy()

    if df.empty:
        return df

    return _prepare_dataframe(df)


def _prepare_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Apply cleaning, derived columns, merchant-based auto-categorization, and flags."""
    import json as _json

    # Parse dates
    df["transaction_date"] = pd.to_datetime(
        df["transaction_date"], format="mixed", errors="coerce"
    )
    df["value_date"] = pd.to_datetime(
        df["value_date"], format="mixed", errors="coerce"
    )

    # Clean amount
    df["amount"] = pd.to_numeric(df["amount"], errors="coerce").fillna(0)
    df["current_balance"] = pd.to_numeric(
        df["current_balance"], errors="coerce"
    ).fillna(0)

    # Fill NaN strings
    for col in ["category", "sub_category", "narration", "fip_id", "transaction_type",
                 "transaction_mode", "merchants"]:
        df[col] = df[col].fillna("")

    # ---- Extract merchant_name from the JSON merchants column ----
    def _parse_merchant_name(raw: str) -> str:
        if not raw:
            return ""
        try:
            data = _json.loads(raw)
            if isinstance(data, list) and len(data) > 0:
                return str(data[0].get("merchantName", ""))
        except (_json.JSONDecodeError, TypeError, IndexError):
            pass
        return ""

    df["merchant_name"] = df["merchants"].apply(_parse_merchant_name)

    # ---- Auto-classify rows that have NO category using merchant + narration ----
    empty_mask = df["category"] == ""
    if empty_mask.any():
        # Build a combined text field for matching (uppercase)
        combined = (df.loc[empty_mask, "merchant_name"] + " " +
                    df.loc[empty_mask, "narration"]).str.upper()

        for keywords, cat, sub in MERCHANT_KEYWORD_RULES:
            # Build regex: match any keyword
            pattern = "|".join(re.escape(k) if ".*" not in k else k
                               for k in keywords)
            matched = combined.str.contains(pattern, na=False, regex=True)
            # Only apply to rows still uncategorized
            still_empty = df.loc[empty_mask, "category"] == ""
            to_update = matched & still_empty
            if to_update.any():
                idx = to_update[to_update].index
                df.loc[idx, "category"] = cat
                df.loc[idx, "sub_category"] = sub

    # ---- Derived columns ----
    df["year_month"] = df["transaction_date"].dt.to_period("M").astype(str)
    df["week_of_month"] = df["transaction_date"].dt.day.apply(
        lambda d: min((d - 1) // 7 + 1, 5) if pd.notna(d) else None
    )
    df["bank"] = df["fip_id"].apply(_extract_bank_name)

    # Assign expense bucket from category (existing + newly auto-classified)
    df["expense_bucket"] = df["category"].map(EXPENSE_BUCKET_MAP).fillna("Uncategorized")

    # Flag SIPs
    df["is_sip"] = df.apply(_is_sip_transaction, axis=1)

    return df


def _extract_bank_name(fip_id: str) -> str:
    """Extract a readable bank name from fip_id."""
    if not fip_id:
        return "Unknown"
    mapping = {
        "HDFC-FIP": "HDFC",
        "ICICI-FIP": "ICICI",
        "sbi-fip": "SBI",
        "AXIS001": "Axis",
        "BARBFIP": "Bank of Baroda",
        "KotakMahindraBank-FIP": "Kotak",
        "YESB-FIP": "Yes Bank",
        "PNB-FIP": "PNB",
        "BOI-FIP": "BOI",
        "IDFCFirstBank-FIP": "IDFC First",
        "fiplive@indusind": "IndusInd",
        "fiplive@canarabank": "Canara",
        "IBFIP": "Indian Bank",
        "idbibank-fip": "IDBI",
        "AUBank-FIP": "AU Bank",
        "HSBC-FIP": "HSBC",
        "IOB-FIP": "IOB",
        "KBL-FIP": "Karnataka Bank",
        "BOM_FIP": "Bank of Maharashtra",
        "CENTRALFIP": "Central Bank",
        "FDRLFIPPROD": "Federal Bank",
        "UBI-FIP": "Union Bank",
        "UCOB-FIP": "UCO Bank",
        "SLICE_FIP_PROD": "Slice",
        "SURYODAY_SMALL_FINANCE_BANK_FIP_PROD": "Suryoday SFB",
    }
    return mapping.get(fip_id, fip_id)


def _is_sip_transaction(row) -> bool:
    """Detect if a transaction is a SIP/investment instalment."""
    cat = str(row.get("category", "")).upper()
    sub = str(row.get("sub_category", "")).upper()
    narr = str(row.get("narration", "")).upper()

    # Category-based detection
    if cat in ("INVESTMENT DEBIT", "INVESTMENT CREDIT"):
        if sub in ("EQUITIES & MUTUAL FUNDS", "EQUITIES & MUTUAL FUNDS CREDIT"):
            return True

    # Narration-based detection
    for pattern in SIP_NARRATION_PATTERNS:
        if re.search(pattern, narr, re.IGNORECASE):
            return True

    return False


def get_user_ids(df: pd.DataFrame) -> list:
    """Return list of unique user IDs."""
    return sorted(df["user_id"].dropna().unique().tolist())


def get_user_accounts(df: pd.DataFrame, user_id: int) -> list:
    """Return list of bank accounts for a user with bank names."""
    user_df = df[df["user_id"] == user_id]
    accounts = []
    for acc_id in user_df["account_id"].unique():
        acc_df = user_df[user_df["account_id"] == acc_id]
        bank = acc_df["bank"].mode().iloc[0] if len(acc_df) > 0 else "Unknown"
        fip_id = acc_df["fip_id"].mode().iloc[0] if len(acc_df) > 0 else ""
        accounts.append({
            "account_id": acc_id,
            "bank": bank,
            "fip_id": fip_id,
            "transaction_count": len(acc_df),
        })
    return accounts


def compute_monthly_cash_flow(df: pd.DataFrame, user_id: int,
                               account_id: str = None) -> dict:
    """
    Compute monthly cash in/out with max, min, average, and mode.
    """
    user_df = _filter_user(df, user_id, account_id)
    if user_df.empty:
        return {"months": [], "summary": {}}

    # Filter to reasonable date range
    user_df = user_df[user_df["transaction_date"] >= "2025-03-01"]

    credits = user_df[user_df["transaction_type"] == "CREDIT"]
    debits = user_df[user_df["transaction_type"] == "DEBIT"]

    monthly_in = credits.groupby("year_month")["amount"].sum()
    monthly_out = debits.groupby("year_month")["amount"].sum()

    all_months = sorted(set(monthly_in.index) | set(monthly_out.index))

    months = []
    cash_in_values = []
    cash_out_values = []

    for m in all_months:
        ci = float(monthly_in.get(m, 0))
        co = float(monthly_out.get(m, 0))
        cash_in_values.append(ci)
        cash_out_values.append(co)
        months.append({
            "month": m,
            "cash_in": round(ci, 2),
            "cash_out": round(co, 2),
            "net_flow": round(ci - co, 2),
        })

    def _stats(values):
        if not values:
            return {}
        rounded = [round(v, -2) for v in values]  # round to nearest 100 for mode
        mode_val = Counter(rounded).most_common(1)
        return {
            "max": round(max(values), 2),
            "min": round(min(values), 2),
            "average": round(sum(values) / len(values), 2),
            "most_occurred": round(mode_val[0][0], 2) if mode_val else 0,
        }

    return {
        "months": months,
        "summary": {
            "cash_in": _stats(cash_in_values),
            "cash_out": _stats(cash_out_values),
        },
    }


def compute_free_cash_flow(df: pd.DataFrame, user_id: int,
                            account_id: str = None) -> dict:
    """
    Identify free cash flows for 1-week, 2-week, 3-week windows monthly.
    Free cash flow = periods where balance sits idle (no significant outflow).
    We compute: for each month, the balance at end of week 1, 2, 3, 4
    and identify idle funds that could be deployed in liquid funds.
    """
    user_df = _filter_user(df, user_id, account_id)
    user_df = user_df[user_df["transaction_date"] >= "2025-03-01"].copy()

    if user_df.empty:
        return {"months": []}

    # Normalize to timezone-naive for consistent comparisons
    if user_df["transaction_date"].dt.tz is not None:
        user_df["transaction_date"] = user_df["transaction_date"].dt.tz_localize(None)

    user_df = user_df.sort_values("transaction_date")
    results = []

    for ym in sorted(user_df["year_month"].unique()):
        month_df = user_df[user_df["year_month"] == ym].copy()
        if month_df.empty:
            continue

        # Get the month's date range
        first_day = month_df["transaction_date"].min()
        year = first_day.year
        month = first_day.month

        # Weekly windows
        weekly_data = []
        for week_num in range(1, 5):
            week_start_day = (week_num - 1) * 7 + 1
            week_end_day = min(week_num * 7, 28)

            try:
                ws = datetime(year, month, week_start_day)
                we = datetime(year, month, week_end_day, 23, 59, 59)
            except ValueError:
                continue

            week_txns = month_df[
                (month_df["transaction_date"] >= ws) &
                (month_df["transaction_date"] <= we)
            ]

            total_in = float(week_txns[week_txns["transaction_type"] == "CREDIT"]["amount"].sum())
            total_out = float(week_txns[week_txns["transaction_type"] == "DEBIT"]["amount"].sum())

            # Balance at end of week (last known balance)
            if not week_txns.empty:
                end_balance = float(week_txns.iloc[-1]["current_balance"])
            else:
                end_balance = 0

            weekly_data.append({
                "week": week_num,
                "cash_in": round(total_in, 2),
                "cash_out": round(total_out, 2),
                "net_flow": round(total_in - total_out, 2),
                "end_balance": round(end_balance, 2),
            })

        # Compute idle funds: balance in the account at end of each term.
        # Idle cash week 1 = balance on 7th, week 2 = balance on 14th, week 3 = balance on 21st.
        # We use the last known balance on or before that date.
        total_in = float(month_df[month_df["transaction_type"] == "CREDIT"]["amount"].sum())
        total_out = float(month_df[month_df["transaction_type"] == "DEBIT"]["amount"].sum())

        balances = month_df.groupby(month_df["transaction_date"].dt.date)["current_balance"].last()

        def _balance_on_day(day: int) -> float:
            """Get the last known balance on or before the given day of the month."""
            from datetime import date as _date
            try:
                target = _date(year, month, day)
            except ValueError:
                return 0.0
            # Find the latest balance on or before target
            eligible = balances[balances.index <= target]
            if eligible.empty:
                return 0.0
            return float(eligible.iloc[-1])

        idle_1w = _balance_on_day(7)
        idle_2w = _balance_on_day(14)
        idle_3w = _balance_on_day(21)

        if len(balances) > 0:
            min_balance = float(balances.min())
            avg_balance = float(balances.mean())
        else:
            min_balance = avg_balance = 0

        results.append({
            "month": ym,
            "weekly_breakdown": weekly_data,
            "total_cash_in": round(total_in, 2),
            "total_cash_out": round(total_out, 2),
            "min_balance": round(min_balance, 2),
            "avg_balance": round(avg_balance, 2),
            "idle_funds": {
                "1_week": round(max(idle_1w, 0), 2),
                "2_weeks": round(max(idle_2w, 0), 2),
                "3_weeks": round(max(idle_3w, 0), 2),
            },
            "potential_earnings": {
                "1_week": round(max(idle_1w, 0) * 0.065 / 52, 2),
                "2_weeks": round(max(idle_2w, 0) * 0.065 / 26, 2),
                "3_weeks": round(max(idle_3w, 0) * 0.065 / 17.33, 2),
            },
        })

    return {"months": results}


def compute_sip_summary(df: pd.DataFrame, user_id: int,
                         account_id: str = None) -> dict:
    """Identify and summarize SIP/investment instalments."""
    user_df = _filter_user(df, user_id, account_id)
    user_df = user_df[user_df["transaction_date"] >= "2025-03-01"]

    sip_df = user_df[user_df["is_sip"]]

    if sip_df.empty:
        return {"monthly": [], "total_invested": 0, "sip_count": 0, "sips": []}

    # Monthly SIP summary
    monthly = []
    for ym in sorted(sip_df["year_month"].unique()):
        m_df = sip_df[sip_df["year_month"] == ym]
        debits = m_df[m_df["transaction_type"] == "DEBIT"]
        credits = m_df[m_df["transaction_type"] == "CREDIT"]
        monthly.append({
            "month": ym,
            "invested": round(float(debits["amount"].sum()), 2),
            "redeemed": round(float(credits["amount"].sum()), 2),
            "count": len(m_df),
        })

    # Individual SIP patterns (recurring amounts)
    debit_sips = sip_df[sip_df["transaction_type"] == "DEBIT"]
    sip_amounts = debit_sips.groupby(
        debit_sips["amount"].round(-1)
    ).agg(
        count=("amount", "size"),
        narration=("narration", "first"),
    ).reset_index()
    sip_amounts = sip_amounts[sip_amounts["count"] >= 2].sort_values("count", ascending=False)

    sips = []
    for _, row in sip_amounts.head(20).iterrows():
        sips.append({
            "amount": float(row["amount"]),
            "frequency": int(row["count"]),
            "sample_narration": str(row["narration"])[:100],
        })

    return {
        "monthly": monthly,
        "total_invested": round(float(debit_sips["amount"].sum()), 2),
        "total_redeemed": round(
            float(sip_df[sip_df["transaction_type"] == "CREDIT"]["amount"].sum()), 2
        ),
        "sip_count": len(debit_sips),
        "sips": sips,
    }


def compute_expense_breakdown(df: pd.DataFrame, user_id: int,
                               account_id: str = None) -> dict:
    """Categorize all expenses into buckets."""
    user_df = _filter_user(df, user_id, account_id)
    user_df = user_df[user_df["transaction_date"] >= "2025-03-01"]
    debits = user_df[user_df["transaction_type"] == "DEBIT"]

    if debits.empty:
        return {"buckets": [], "monthly": []}

    # Overall bucket breakdown
    bucket_totals = debits.groupby("expense_bucket").agg(
        total=("amount", "sum"),
        count=("amount", "size"),
        avg=("amount", "mean"),
    ).reset_index()
    bucket_totals = bucket_totals.sort_values("total", ascending=False)

    buckets = []
    grand_total = float(debits["amount"].sum())
    for _, row in bucket_totals.iterrows():
        buckets.append({
            "bucket": row["expense_bucket"],
            "total": round(float(row["total"]), 2),
            "count": int(row["count"]),
            "average": round(float(row["avg"]), 2),
            "percentage": round(float(row["total"]) / grand_total * 100, 1) if grand_total > 0 else 0,
        })

    # Monthly category breakdown
    monthly = []
    for ym in sorted(debits["year_month"].unique()):
        m_df = debits[debits["year_month"] == ym]
        cats = m_df.groupby("expense_bucket")["amount"].sum().to_dict()
        monthly.append({
            "month": ym,
            "total": round(float(m_df["amount"].sum()), 2),
            "categories": {k: round(float(v), 2) for k, v in cats.items()},
        })

    return {
        "buckets": buckets,
        "monthly": monthly,
        "grand_total": round(grand_total, 2),
    }


def get_uncategorized_transactions(df: pd.DataFrame, user_id: int,
                                    account_id: str = None,
                                    limit: int = 50) -> list:
    """Get transactions that still need manual categorization."""
    user_df = _filter_user(df, user_id, account_id)
    user_df = user_df[user_df["transaction_date"] >= "2025-03-01"]

    # Truly uncategorized = category is still empty after auto-classification
    uncat = user_df[user_df["category"] == ""].copy()

    uncat = uncat.sort_values("amount", ascending=False).head(limit)

    items = []
    for _, row in uncat.iterrows():
        items.append({
            "id": int(row["id"]) if pd.notna(row["id"]) else 0,
            "transaction_date": str(row["transaction_date"])[:10],
            "amount": round(float(row["amount"]), 2),
            "transaction_type": row["transaction_type"],
            "narration": str(row["narration"])[:150],
            "merchant_name": str(row.get("merchant_name", ""))[:100],
            "category": row["category"],
            "sub_category": row["sub_category"],
            "transaction_mode": row["transaction_mode"],
            "bank": row["bank"],
        })

    return items


def _filter_user(df: pd.DataFrame, user_id: int,
                  account_id: str = None) -> pd.DataFrame:
    """Filter dataframe by user and optionally account."""
    filtered = df[df["user_id"] == user_id]
    if account_id:
        filtered = filtered[filtered["account_id"] == account_id]
    return filtered


# ---------------------------------------------------------------------------
# Passive income detection
# ---------------------------------------------------------------------------

# Income categories that represent real recurring passive income post-retirement
PASSIVE_INCOME_CATEGORIES = {
    "Rent Credit": "Rental Income",
    "Pension": "Pension",
}


def detect_passive_income(df: pd.DataFrame, user_id: int,
                           account_id: str = None) -> dict:
    """
    Detect recurring non-salary income streams from transaction history.
    Returns sources that appear in at least 2 months with their average monthly amount.
    """
    user_df = _filter_user(df, user_id, account_id)
    user_df = user_df[
        (user_df["transaction_date"] >= "2025-03-01") &
        (user_df["transaction_type"] == "CREDIT")
    ]

    if user_df.empty:
        return {"sources": [], "total_monthly_passive": 0}

    sources = []

    for cat, label in PASSIVE_INCOME_CATEGORIES.items():
        cat_df = user_df[user_df["category"] == cat]
        if cat_df.empty:
            continue

        # Check how many distinct months this appears in
        months_present = cat_df["year_month"].nunique()
        total_months = user_df["year_month"].nunique()

        if months_present < 2:
            continue  # not recurring enough

        total_amount = float(cat_df["amount"].sum())
        monthly_avg = total_amount / max(total_months, 1)
        frequency_pct = (months_present / max(total_months, 1)) * 100

        sources.append({
            "category": cat,
            "label": label,
            "total_amount": round(total_amount, 2),
            "monthly_average": round(monthly_avg, 2),
            "months_present": months_present,
            "total_months": total_months,
            "frequency_pct": round(frequency_pct, 1),
        })

    sources.sort(key=lambda x: x["monthly_average"], reverse=True)
    total_monthly = sum(s["monthly_average"] for s in sources)

    return {
        "sources": sources,
        "total_monthly_passive": round(total_monthly, 2),
    }
