"""
Training Store — Persists user-corrected categorizations for few-shot learning.
Stores corrections as JSON so the LLM can learn from user feedback.
"""

import os
import json
from datetime import datetime

TRAINING_FILE = os.path.join(os.path.dirname(__file__), "user_training_data.json")


def _load_training_data() -> list[dict]:
    """Load existing training data from disk."""
    if not os.path.exists(TRAINING_FILE):
        return []
    try:
        with open(TRAINING_FILE, "r") as f:
            return json.load(f)
    except (json.JSONDecodeError, IOError):
        return []


def _save_training_data(data: list[dict]):
    """Persist training data to disk."""
    with open(TRAINING_FILE, "w") as f:
        json.dump(data, f, indent=2, default=str)


def save_user_correction(
    transaction_id: int,
    narration: str,
    amount: float,
    transaction_type: str,
    transaction_mode: str,
    ai_category: str,
    ai_sub_category: str,
    user_category: str,
    user_sub_category: str,
    user_id: int = 0,
):
    """
    Save a user correction when they edit an AI suggestion.
    This builds the few-shot training set for future categorizations.
    """
    data = _load_training_data()

    correction = {
        "timestamp": datetime.now().isoformat(),
        "user_id": user_id,
        "transaction_id": transaction_id,
        "narration": narration,
        "amount": amount,
        "transaction_type": transaction_type,
        "transaction_mode": transaction_mode,
        "ai_category": ai_category,
        "ai_sub_category": ai_sub_category,
        "user_category": user_category,
        "user_sub_category": user_sub_category,
        "was_corrected": ai_category != user_category or ai_sub_category != user_sub_category,
    }

    # Avoid duplicates for same transaction
    data = [d for d in data if d.get("transaction_id") != transaction_id]
    data.append(correction)

    # Keep last 500 corrections to avoid unbounded growth
    if len(data) > 500:
        data = data[-500:]

    _save_training_data(data)
    return correction


def get_training_examples(limit: int = 15) -> list[dict]:
    """
    Get the most relevant training examples for few-shot prompting.
    Prioritizes corrections (where user disagreed with AI) and recent entries.
    """
    data = _load_training_data()

    # Prioritize corrections over confirmations
    corrections = [d for d in data if d.get("was_corrected", False)]
    confirmations = [d for d in data if not d.get("was_corrected", False)]

    # Take mostly corrections, fill with confirmations
    examples = corrections[-limit:]
    remaining = limit - len(examples)
    if remaining > 0:
        examples += confirmations[-remaining:]

    return examples[-limit:]


def get_training_stats() -> dict:
    """Get stats about the training data."""
    data = _load_training_data()
    corrections = [d for d in data if d.get("was_corrected", False)]
    return {
        "total_entries": len(data),
        "corrections": len(corrections),
        "confirmations": len(data) - len(corrections),
    }
