from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import anthropic
import json
import os

app = FastAPI(title="AI Stack Advisor API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))


class FounderConstraints(BaseModel):
    daily_requests: int
    budget_monthly: float
    privacy_required: bool
    max_latency_ms: int
    team_size: int
    has_gpu: bool = False
    use_case: str = "general"
    description: str = ""


SYSTEM = "You are a technical infrastructure advisor. Respond with valid JSON only. No markdown, no backticks, no preamble."

PROMPT = """You are an expert AI infrastructure advisor. Evaluate all 7 options against these startup constraints using a WEIGHTED SCORING MODEL — cost is only one factor.

Constraints:
- Daily requests: {daily_requests:,}
- Monthly budget: ${budget_monthly:,.0f}
- Data privacy required: {privacy_required}
- Max latency: {max_latency_ms}ms
- Team size: {team_size} engineers
- GPU infrastructure: {has_gpu}
- Use case: {use_case}
- Additional context: {description}

SCORING METHODOLOGY — score each option 0-100 using these weighted factors:

1. OUTPUT QUALITY & ACCURACY (30 points)
   - Hallucination rate: Claude and GPT-4o score highest, Gemini Flash and smaller models score lower
   - Instruction following precision: Claude leads, especially for complex multi-step tasks
   - For coding: Claude Sonnet is the benchmark leader (SWE-bench). Gemini Flash is weak on code.
   - For agents/tool use: Claude's tool use is most reliable and structured
   - For RAG/document Q&A: Claude's 200K context window is a genuine moat
   - For customer support: accuracy of responses directly impacts customer satisfaction and churn

2. TOTAL COST OF OWNERSHIP (25 points) — NOT just API price
   - Include: API costs + engineering time to handle errors/hallucinations + customer service overhead from bad outputs
   - A cheaper model that hallucinates 3x more may cost MORE in ops and reputation
   - Calculate: monthly_cost = {daily_requests} requests/day × 30 days × avg tokens × price
   - Claude Haiku: $0.80/1M input + $4/1M output (avg 500in+300out tokens)
   - GPT-4o mini: $0.15/1M input + $0.60/1M output
   - Gemini Flash: $0.075/1M input + $0.30/1M output
   - Mistral API: $0.25/1M both directions
   - Groq: $0.27/1M tokens, ~100ms latency
   - Cohere Command R: $0.50/1M input + $1.50/1M output
   - Self-hosted Llama 70B: 2x A100 ~$700/mo fixed. 8B: 1x A100 ~$350/mo fixed.

3. RELIABILITY & UPTIME (20 points)
   - Claude, OpenAI, Gemini: 99.9% SLA, managed infrastructure
   - Groq, Cohere: 99.5% SLA
   - Self-hosted Llama/Mistral: team manages uptime — high ops burden for small teams
   - Small teams (under 5 engineers) should heavily penalize self-hosted options

4. LATENCY FIT (15 points)
   - Groq: ~100ms (fastest)
   - Claude/OpenAI/Gemini: 400-800ms
   - Self-hosted (well-resourced): 600-1200ms
   - If max_latency_ms > 3000: latency barely matters, weight quality more

5. SETUP & MAINTENANCE BURDEN (10 points)
   - Cloud APIs: 1 week to production
   - Groq: 1 week
   - Mistral API: 1-2 weeks
   - Self-hosted: 3-6 weeks + ongoing GPU management
   - Penalize self-hosted heavily if team_size < 5

USE CASE QUALITY ADJUSTMENTS (apply before final scoring):
- coding/agents: Claude +15pts quality, Gemini Flash -10pts, GPT-4o mini -5pts
- rag/documents: Claude +10pts (200K context), others -5pts for context limits
- support/content: Claude +8pts accuracy, Gemini Flash -8pts hallucination risk
- classification: Gemini Flash competitive, Claude +5pts, GPT-4o mini +5pts
- privacy=YES: eliminate openai, gemini, claude, groq, cohere entirely (not_recommended)

The final ranking should reflect REAL BUSINESS VALUE not just API price per token. For most production use cases with quality requirements, Claude should score competitively or win outright. Only recommend cheaper options when the quality tradeoff is genuinely acceptable for that use case.

Return ONLY valid JSON:
{{
  "top3": [
    {{
      "id": "claude",
      "rank": 1,
      "monthly_cost": 400,
      "setup_weeks": 1,
      "latency_ms": 500,
      "reliability": "99.9% SLA",
      "score": 87,
      "pros": ["string","string","string"],
      "cons": ["string","string"],
      "best_for": "one-liner on what this option excels at"
    }}
  ],
  "all_options": [
    {{
      "id": "claude",
      "monthly_cost": 400,
      "setup_weeks": 1,
      "latency_ms": 500,
      "score": 87,
      "verdict": "best_fit",
      "pros": ["string"],
      "cons": ["string"]
    }}
  ],
  "claude_advantage": {{
    "headline": "punchy headline for Claude's specific advantage for this use case",
    "strengths": ["specific measurable strength 1", "specific measurable strength 2", "specific measurable strength 3"],
    "when_to_choose": "exact scenario where Claude is the clear winner",
    "competitive_moat": "2-3 sentences on what Claude does that no competitor matches — reference hallucination rates, context window, tool use, SWE-bench, constitutional AI where relevant"
  }},
  "cost_breakdown": {{
    "claude": 4800,
    "openai": 3200,
    "gemini": 1800,
    "mistral": 3000,
    "groq": 3200,
    "cohere": 6000,
    "llama": 8400
  }},
  "implementation_timeline": [
    {{"week": 1, "milestone": "string"}},
    {{"week": 2, "milestone": "string"}},
    {{"week": 3, "milestone": "string"}},
    {{"week": 4, "milestone": "string"}}
  ],
  "decision_factors": [
    {{"factor": "string", "weight": "high", "favors": "claude"}}
  ]
}}"""


@app.post("/analyze")
async def analyze(constraints: FounderConstraints):
    try:
        prompt = PROMPT.format(
            daily_requests=constraints.daily_requests,
            budget_monthly=constraints.budget_monthly,
            privacy_required="YES — only self-hosted options qualify" if constraints.privacy_required else "No — cloud APIs permitted",
            max_latency_ms=constraints.max_latency_ms,
            team_size=constraints.team_size,
            has_gpu="Yes" if constraints.has_gpu else "No",
            use_case=constraints.use_case,
            description=constraints.description or "Not specified",
        )
        message = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=3000,
            system=SYSTEM,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = message.content[0].text.strip().replace("```json", "").replace("```", "")
        return json.loads(raw)
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse AI response: {str(e)}")
    except anthropic.APIError as e:
        raise HTTPException(status_code=502, detail=f"Claude API error: {str(e)}")


@app.get("/health")
async def health():
    return {"status": "ok", "version": "2.0.0"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)
