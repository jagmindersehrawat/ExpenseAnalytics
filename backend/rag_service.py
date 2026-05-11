"""
RAG Service — Personal Finance Knowledge Base
Indexes NISM documents into ChromaDB and retrieves relevant chunks for Q&A.
"""

import os
import hashlib
import chromadb
from chromadb.utils import embedding_functions
import PyPDF2
import httpx
import json
import re

OLLAMA_URL = "http://localhost:11434"
MODEL = "llama3.1:8b"

DOCS_DIR = os.path.join(os.path.dirname(__file__), "NISM Documents")
CHROMA_DIR = os.path.join(os.path.dirname(__file__), ".chroma_db")

# Use Ollama embeddings via ChromaDB's default or sentence-transformers
# We'll use the default all-MiniLM-L6-v2 from sentence-transformers
EMBEDDING_FN = embedding_functions.SentenceTransformerEmbeddingFunction(
    model_name="all-MiniLM-L6-v2"
)

# Singleton
_collection = None


def _get_collection():
    """Get or create the ChromaDB collection."""
    global _collection
    if _collection is not None:
        return _collection

    client = chromadb.PersistentClient(path=CHROMA_DIR)
    _collection = client.get_or_create_collection(
        name="nism_knowledge_base",
        embedding_function=EMBEDDING_FN,
        metadata={"hnsw:space": "cosine"},
    )
    return _collection


def index_documents():
    """
    Index all PDFs in the NISM Documents folder.
    Skips if already indexed (checks by document hash).
    """
    collection = _get_collection()

    if not os.path.exists(DOCS_DIR):
        print("[RAG] No documents directory found at %s" % DOCS_DIR)
        return

    pdf_files = [f for f in os.listdir(DOCS_DIR) if f.lower().endswith(".pdf")]
    if not pdf_files:
        print("[RAG] No PDF files found")
        return

    existing_ids = set(collection.get()["ids"]) if collection.count() > 0 else set()
    print("[RAG] Collection has %d existing chunks" % len(existing_ids))

    total_new = 0
    for pdf_file in pdf_files:
        filepath = os.path.join(DOCS_DIR, pdf_file)
        file_hash = _file_hash(filepath)

        # Check if this file is already indexed
        prefix = file_hash[:8]
        if any(eid.startswith(prefix) for eid in existing_ids):
            print("[RAG] Skipping %s (already indexed)" % pdf_file)
            continue

        print("[RAG] Indexing %s..." % pdf_file)
        chunks = _extract_chunks_from_pdf(filepath)
        if not chunks:
            print("[RAG]   No text extracted")
            continue

        # Add to collection in batches
        batch_size = 100
        for i in range(0, len(chunks), batch_size):
            batch = chunks[i:i + batch_size]
            ids = ["%s_%04d" % (prefix, i + j) for j in range(len(batch))]
            metadatas = [{"source": pdf_file, "chunk_index": i + j} for j in range(len(batch))]
            collection.add(
                ids=ids,
                documents=batch,
                metadatas=metadatas,
            )

        total_new += len(chunks)
        print("[RAG]   Added %d chunks from %s" % (len(chunks), pdf_file))

    print("[RAG] Indexing complete. Total new chunks: %d. Collection size: %d" % (
        total_new, collection.count()))


def _extract_chunks_from_pdf(filepath: str, chunk_size: int = 800, overlap: int = 100) -> list:
    """Extract text from PDF and split into overlapping chunks."""
    try:
        reader = PyPDF2.PdfReader(filepath)
    except Exception as e:
        print("[RAG] Error reading PDF %s: %s" % (filepath, e))
        return []

    full_text = ""
    for page in reader.pages:
        text = page.extract_text()
        if text:
            full_text += text + "\n"

    if not full_text.strip():
        return []

    # Clean up text
    full_text = re.sub(r'\n{3,}', '\n\n', full_text)
    full_text = re.sub(r' {2,}', ' ', full_text)

    # Split into chunks
    chunks = []
    words = full_text.split()
    i = 0
    while i < len(words):
        chunk_words = words[i:i + chunk_size]
        chunk = " ".join(chunk_words)
        if len(chunk.strip()) > 50:  # Skip very short chunks
            chunks.append(chunk.strip())
        i += chunk_size - overlap

    return chunks


def _file_hash(filepath: str) -> str:
    """Get a short hash of the file for deduplication."""
    h = hashlib.md5()
    with open(filepath, "rb") as f:
        h.update(f.read(8192))  # Hash first 8KB for speed
    return h.hexdigest()


def search_knowledge_base(query: str, n_results: int = 5) -> list:
    """Search the knowledge base for relevant chunks."""
    collection = _get_collection()
    if collection.count() == 0:
        return []

    results = collection.query(
        query_texts=[query],
        n_results=n_results,
    )

    chunks = []
    if results and results["documents"]:
        for i, doc in enumerate(results["documents"][0]):
            meta = results["metadatas"][0][i] if results["metadatas"] else {}
            distance = results["distances"][0][i] if results["distances"] else 0
            chunks.append({
                "text": doc,
                "source": meta.get("source", "unknown"),
                "relevance": round(1 - distance, 3),  # cosine similarity
            })

    return chunks


async def answer_finance_question(question: str) -> dict:
    """
    Answer a personal finance question using ONLY the knowledge base.
    Returns the answer and source chunks used.
    """
    # Search for relevant context
    chunks = search_knowledge_base(question, n_results=5)

    if not chunks:
        return {
            "answer": "I don't have enough information in my knowledge base to answer this question. My knowledge is limited to NISM Investment Adviser certification materials.",
            "sources": [],
        }

    # Filter by relevance — only use chunks with decent similarity
    relevant = [c for c in chunks if c["relevance"] > 0.3]
    if not relevant:
        return {
            "answer": "I couldn't find relevant information in my knowledge base for this question. I can only answer questions related to personal finance topics covered in NISM Investment Adviser materials.",
            "sources": [],
        }

    # Build context from top chunks
    context = "\n\n---\n\n".join([c["text"] for c in relevant[:4]])

    prompt = """You are a personal finance advisor. Answer the user's question using ONLY the context provided below. 
If the answer is not found in the context, say exactly: "I can't answer this question based on my knowledge base."

Do NOT use any knowledge outside the provided context. Keep the answer concise and in Indian financial context.

CONTEXT:
%s

USER QUESTION: %s

ANSWER:""" % (context, question)

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={
                    "model": MODEL,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.1, "num_predict": 500},
                },
            )

            if response.status_code != 200:
                return {"answer": "Sorry, couldn't connect to AI service.", "sources": []}

            result = response.json()
            answer = result.get("response", "").strip()

            sources = [{"source": c["source"], "relevance": c["relevance"]} for c in relevant[:4]]
            return {"answer": answer, "sources": sources}

    except httpx.ConnectError:
        return {"answer": "Cannot connect to Ollama. Is it running?", "sources": []}
    except Exception as e:
        return {"answer": "Error: %s" % str(e), "sources": []}
