# AI Stack Advisor — Claude vs The Field

> Built by Paul Maclean as part of my application for Anthropic's Technical Evangelist role.

A decision-support tool for startup founders choosing between **Claude API, OpenAI, Gemini, Mistral, Groq, Cohere, and self-hosted Llama** — evaluated on real constraints, not just API token price.

## The Problem

Every AI vendor comparison online compares price per token. That's the wrong metric.

A model that hallucinates 8% of the time on coding tasks vs one that hallucinates 3% isn't just "less accurate" — it's thousands of dollars per month in engineer debugging time and customer churn. This tool makes that math visible.

## What It Does

1. Founder inputs their constraints (traffic, budget, privacy, latency, team size)
2. Claude analyzes all 7 options using a weighted scoring model (quality, TCO, reliability, latency, ops burden)
3. Returns a ranked recommendation with:
   - Side-by-side comparison of all 7 options
   - **True Cost of Ownership calculator** — factors in hallucination rate, engineer debug time, and churn risk using real 2025-2026 benchmark data
   - Claude's competitive moat — where and why Claude wins for this specific use case
   - Implementation timeline and decision factors

## Two Modes

| Founder Mode | Evangelist Mode |
|---|---|
| Honest, unbiased results | Claude's strengths surface first |
| TCO calculator shows real winner | Framed around "hidden cost of going cheap" |
| Results fall where they fall | Same honest data, different narrative |

## Why This Exists

Most AI advice is biased toward one vendor. This tool isn't.

I've shipped 5 production Llama pipelines and a full-stack Claude API app. I built this to understand exactly where Claude's moat is — so I can have credible conversations with founders instead of just pitching.

The tool recommends Gemini Flash when budget is the only constraint. It recommends Claude when code quality, agent reliability, or long-context reasoning matter. The TCO calculator shows why the API price difference is often noise and the quality difference is signal.

## TCO Calculator

Hallucination rates sourced from:
- **Vectara HHEM benchmark** (grounded summarization, 2025-2026)
- **AA-Omniscience** (open-ended factual queries, 2026)
- **SWE-bench Verified** (coding tasks, 2025-2026)

Business cost data from Forrester Enterprise AI Cost Analysis 2025 ($14,200/employee/year in hallucination mitigation) and AllAboutAI 2025 ($67.4B global hallucination cost in 2024).

## Stack

- **Backend:** FastAPI + Anthropic Python SDK (`claude-sonnet-4-6`)
- **Frontend:** React + Vite
- **Model:** Weighted scoring across quality, TCO, reliability, latency, and ops burden

## Running Locally

### Backend
```bash
cd backend
pip install -r requirements.txt
export ANTHROPIC_API_KEY="sk-ant-YOUR-KEY"
python3 main.py
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`

## Demo Scenario

**Input:** Code assistance, 2K requests/day, $1,000/mo budget, 3 engineers

**API cost winner:** Gemini Flash at $135/mo

**TCO winner:** Claude API at $27,792/mo total vs Gemini's $72,135/mo

The $657/mo API price difference becomes a $44,000/mo quality difference once you factor in engineer time spent fixing an 8% hallucination rate vs Claude's 3% on coding tasks.

## Built By

**Paul Maclean** — Applied AI engineer  
[github.com/PaulMack430](https://github.com/PaulMack430)
