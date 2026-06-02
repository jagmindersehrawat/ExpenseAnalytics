"""
Ollama LLM integration for transaction categorization.
Uses local Ollama instance with mistral-nemo model.
"""

import httpx
import json
import re
from training_store import get_training_examples

OLLAMA_URL = "http://localhost:11434"
MODEL = "mistral-nemo:latest"

VALID_CATEGORIES = [
    "Salary", "Bank Account Interest", "Dividend", "Cashback", "Refund",
    "Tax Refund", "Pension", "Government Welfare", "Rent Credit",
    "Investment Credit", "Loan Credit", "Insurance Credit",
    "Cash Deposit", "Grocery", "Utility Bills", "Fuel", "Rent Debit",
    "Medical", "Personal Care", "Food & Drinks", "Entertainment",
    "Alcohol", "Shopping", "Home Improvement", "Subscriptions",
    "Travel & Transport", "Education", "Loan Debit", "Credit Card Bill",
    "Insurance Debit", "Tax", "Bank Charges", "Self Transfer",
    "Transfers(P2P) Debit", "Transfers(P2P) Credit", "Wallet Transfer",
    "Merchant Debit", "Merchant Credit", "Cash Withdrawal",
    "Investment Debit", "Gaming/Gambling",
]

VALID_SUB_CATEGORIES = [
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
    "Bounced Cheque", "Penny Drop", "EMI Bounce Debit", "EMI Bounce Credit",
    "Credit Reversal", "Bank Charges Refund", "Scheme",
]


async def categorize_transactions(transactions: list[dict]) -> list[dict]:
    """
    Use Ollama to suggest categories for uncategorized transactions.
    Sends a batch of transactions and gets category suggestions.
    """
    if not transactions:
        return []

    # Build the prompt
    txn_text = "\n".join([
        f"{i+1}. Date: {t['transaction_date']}, Amount: ₹{t['amount']}, "
        f"Type: {t['transaction_type']}, Mode: {t['transaction_mode']}, "
        f"Narration: {t['narration']}"
        for i, t in enumerate(transactions[:20])  # Limit batch size
    ])

    # Build few-shot examples from user corrections
    training_examples = get_training_examples(limit=10)
    few_shot_section = ""
    if training_examples:
        examples_text = "\n".join([
            f"  - Narration: \"{ex['narration']}\", Amount: ₹{ex['amount']}, "
            f"Type: {ex['transaction_type']} → Category: \"{ex['user_category']}\", "
            f"Sub-category: \"{ex['user_sub_category']}\""
            for ex in training_examples
        ])
        few_shot_section = f"""

IMPORTANT: The user has previously corrected these categorizations. Use them as reference:
{examples_text}

Learn from these corrections and apply similar logic to new transactions."""

    prompt = f"""You are a financial transaction categorizer for Indian bank accounts.
Analyze each transaction and suggest the most appropriate category and sub-category.

Valid categories: {json.dumps(VALID_CATEGORIES)}

Valid sub-categories: {json.dumps(VALID_SUB_CATEGORIES)}
{few_shot_section}

Transactions to categorize:
{txn_text}

For each transaction, respond with ONLY a JSON array. Each element should have:
- "index": the transaction number (1-based)
- "category": one of the valid categories
- "sub_category": one of the valid sub-categories
- "confidence": "high", "medium", or "low"
- "reason": brief explanation (max 15 words)

Respond with ONLY the JSON array, no other text."""

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={
                    "model": MODEL,
                    "prompt": prompt,
                    "stream": False,
                    "options": {
                        "temperature": 0.1,
                        "num_predict": 2048,
                    },
                },
            )

            if response.status_code != 200:
                return [{"error": f"Ollama returned status {response.status_code}"}]

            result = response.json()
            text = result.get("response", "")

            # Parse JSON from response
            suggestions = _parse_llm_response(text)

            # Map suggestions back to transactions
            for suggestion in suggestions:
                idx = suggestion.get("index", 0) - 1
                if 0 <= idx < len(transactions):
                    suggestion["transaction_id"] = transactions[idx].get("id", 0)
                    suggestion["narration"] = transactions[idx].get("narration", "")

            return suggestions

    except httpx.ConnectError:
        return [{"error": "Cannot connect to Ollama. Is it running on localhost:11434?"}]
    except Exception as e:
        return [{"error": f"LLM categorization failed: {str(e)}"}]


def _parse_llm_response(text: str) -> list[dict]:
    """Parse JSON array from LLM response, handling common formatting issues."""
    # Try direct JSON parse
    text = text.strip()

    # Try to find JSON array in the response
    match = re.search(r'\[.*\]', text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group())
        except json.JSONDecodeError:
            pass

    # Try to fix common issues
    try:
        # Remove markdown code blocks
        cleaned = re.sub(r'```json?\s*', '', text)
        cleaned = re.sub(r'```', '', cleaned)
        cleaned = cleaned.strip()
        match = re.search(r'\[.*\]', cleaned, re.DOTALL)
        if match:
            return json.loads(match.group())
    except (json.JSONDecodeError, AttributeError):
        pass

    return [{"error": "Could not parse LLM response", "raw": text[:500]}]


async def check_ollama_status() -> dict:
    """Check if Ollama is running and the model is available."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(f"{OLLAMA_URL}/api/tags")
            if response.status_code == 200:
                models = response.json().get("models", [])
                model_names = [m["name"] for m in models]
                return {
                    "status": "connected",
                    "models": model_names,
                    "selected_model": MODEL,
                    "model_available": MODEL in model_names,
                }
            return {"status": "error", "message": f"Status {response.status_code}"}
    except httpx.ConnectError:
        return {"status": "disconnected", "message": "Ollama not running"}
    except Exception as e:
        return {"status": "error", "message": str(e)}
