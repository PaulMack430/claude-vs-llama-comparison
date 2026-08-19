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

PROMPT = """You are an expert AI infrastructure advisor who knows every major LLM option deeply. Analyze these startup constraints and rank ALL options honestly.

Constraints:
- Daily requests: {daily_requests:,}
- Monthly budget: ${budget_monthly:,.0f}
- Data privacy required (no external APIs): {privacy_required}
- Max latency: {max_latency_ms}ms
- Team size: {team_size} engineers
- GPU infrastructure: {has_gpu}
- Use case: {use_case}
- Additional context: {description}

Evaluate these options:
1. claude - Anthropic Claude API (Haiku for cost, Sonnet for quality). Haiku: ~$0.80/1M input + $4/1M output. Avg req ~500 input + 300 output tokens.
2. openai - OpenAI API (GPT-4o mini for cost, GPT-4o for quality). Mini: ~$0.15/1M input + $0.60/1M output.
3. gemini - Google Gemini API (Flash for cost, Pro for quality). Flash: ~$0.075/1M input + $0.30/1M output.
4. mistral - Mistral API or self-hosted. API: ~$0.25/1M input + $0.25/1M output (Mistral 7B). Self-hosted: 1x A100 ~$350/mo.
5. groq - Groq cloud inference (Llama/Mistral on custom silicon). ~$0.27/1M tokens. Extremely low latency ~100ms.
6. cohere - Cohere API. Command R: ~$0.50/1M input + $1.50/1M output. Strong RAG/enterprise features.
7. llama - Self-hosted Llama. 70B: 2x A100 ~$700/mo. 8B: 1x A100 ~$350/mo.

Calculate monthly costs based on actual {daily_requests} requests/day × 30 days.

Privacy note: if privacy_required=true, openai/gemini/claude/groq/cohere are NOT viable — only mistral self-hosted and llama qualify.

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
      "name": "Claude API",
      "monthly_cost": 400,
      "setup_weeks": 1,
      "latency_ms": 500,
      "reliability": "99.9% SLA",
      "score": 87,
      "verdict": "best_fit" | "viable" | "not_recommended",
      "pros": ["string"],
      "cons": ["string"]
    }}
  ],
  "claude_advantage": {{
    "headline": "short punchy headline for when Claude specifically wins",
    "strengths": ["specific strength 1", "specific strength 2", "specific strength 3"],
    "when_to_choose": "one sentence: the exact scenario where Claude is the clear winner",
    "competitive_moat": "2-3 sentences on what Claude does that no competitor matches for this use case"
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
    {{"week": 1, "milestone": "string"}}
  ],
  "decision_factors": [
    {{"factor": "string", "weight": "high"|"medium"|"low", "favors": "claude"|"openai"|"gemini"|"mistral"|"groq"|"cohere"|"llama"|"neutral"}}
  ]
}}"""


@app.post("/analyze")
async def analyze(constraints: FounderConstraints):
    try:
        prompt = PROMPT.format(
            daily_requests=constraints.daily_requests,
            budget_monthly=constraints.budget_monthly,
            privacy_required="YES — cannot use external APIs" if constraints.privacy_required else "No",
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
