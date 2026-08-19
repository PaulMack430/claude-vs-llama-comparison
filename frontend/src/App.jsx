import { useState, useMemo } from "react";

// Hallucination rates by use case — sourced from Vectara HHEM benchmark,
// AA-Omniscience, and SWE-bench 2025-2026. These vary significantly by task type.
const HALL_RATES = {
  support:        { claude:0.060, openai:0.040, gemini:0.033, mistral:0.080, groq:0.100, cohere:0.060, llama:0.120 },
  content:        { claude:0.060, openai:0.040, gemini:0.033, mistral:0.080, groq:0.100, cohere:0.060, llama:0.120 },
  coding:         { claude:0.030, openai:0.042, gemini:0.080, mistral:0.100, groq:0.120, cohere:0.090, llama:0.110 },
  rag:            { claude:0.044, openai:0.015, gemini:0.007, mistral:0.080, groq:0.100, cohere:0.050, llama:0.090 },
  agents:         { claude:0.035, openai:0.050, gemini:0.090, mistral:0.110, groq:0.130, cohere:0.100, llama:0.120 },
  classification: { claude:0.030, openai:0.035, gemini:0.025, mistral:0.060, groq:0.080, cohere:0.040, llama:0.090 },
  other:          { claude:0.050, openai:0.045, gemini:0.050, mistral:0.090, groq:0.110, cohere:0.070, llama:0.110 },
};

const COLORS = {
  claude:"#5B8DEF", openai:"#10A37F", gemini:"#8B5CF6",
  mistral:"#F59E0B", groq:"#EC4899", cohere:"#06B6D4", llama:"#34D399"
};
const DIMS = {
  claude:"rgba(91,141,239,0.12)", openai:"rgba(16,163,127,0.12)", gemini:"rgba(139,92,246,0.12)",
  mistral:"rgba(245,158,11,0.12)", groq:"rgba(236,72,153,0.12)", cohere:"rgba(6,182,212,0.12)", llama:"rgba(52,211,153,0.12)"
};
const NAMES = {
  claude:"Claude API", openai:"OpenAI API", gemini:"Gemini API",
  mistral:"Mistral", groq:"Groq", cohere:"Cohere", llama:"Self-hosted Llama"
};
const VERDC = { best_fit:"#34D399", viable:"#FBBF24", not_recommended:"#F87171" };
const VERDL = { best_fit:"Best fit", viable:"Viable", not_recommended:"Not recommended" };

function fmt$(n) { return "$" + Math.round(n).toLocaleString(); }
function fmtPct(n) { return (n * 100).toFixed(1) + "%"; }

const surface = { background:"#12151F", border:"1px solid #252A3A", borderRadius:12, padding:24 };
const secLabel = { fontSize:11, fontWeight:500, letterSpacing:"0.07em", textTransform:"uppercase", color:"#5A6080", marginBottom:14, display:"block" };

// ── UI primitives ────────────────────────────────────────────────────────────

function Slider({ label, min, max, step, value, onChange, display }) {
  const [raw, setRaw] = useState(null);
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:5 }}>
      <label style={{ fontSize:12, color:"#9AA0B8", fontWeight:500 }}>{label}</label>
      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e => { setRaw(null); onChange(Number(e.target.value)); }}
          style={{ flex:1, accentColor:"#5B8DEF", cursor:"pointer", minWidth:0 }} />
        <input type="number" step={step}
          value={raw !== null ? raw : value}
          onFocus={() => setRaw("")}
          onChange={e => setRaw(e.target.value)}
          onBlur={() => {
            const v = Number(raw);
            setRaw(null);
            if (!isNaN(v) && raw !== "") onChange(Math.min(max, Math.max(min, v)));
          }}
          style={{ width:72, background:"#1A1E2E", border:"1px solid #252A3A", borderRadius:6,
            padding:"3px 8px", color:"#fff", fontFamily:"monospace", fontSize:12, textAlign:"right" }} />
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <div onClick={() => onChange(!checked)} style={{ display:"flex", alignItems:"center", gap:10, cursor:"pointer", userSelect:"none" }}>
      <div style={{ width:36, height:20, borderRadius:10, background:checked?"#5B8DEF":"#252A3A", position:"relative", transition:"background 0.18s", flexShrink:0 }}>
        <div style={{ position:"absolute", top:3, left:checked?19:3, width:14, height:14, borderRadius:"50%", background:"#fff", transition:"left 0.18s" }} />
      </div>
      <span style={{ fontSize:13, color:"#E8EAF2" }}>{label}</span>
    </div>
  );
}

function StatRow({ k, v }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline" }}>
      <span style={{ fontSize:11, color:"#5A6080" }}>{k}</span>
      <span style={{ fontFamily:"monospace", fontSize:12, color:"#E8EAF2" }}>{v}</span>
    </div>
  );
}

function CostBar({ label, color, value, max }) {
  const pct = Math.max(4, Math.round((value / max) * 100));
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:4, marginBottom:10 }}>
      <div style={{ display:"flex", justifyContent:"space-between", fontSize:12 }}>
        <span style={{ color }}>{label}</span>
        <span style={{ fontFamily:"monospace", color:"#E8EAF2" }}>{fmt$(value)}/yr</span>
      </div>
      <div style={{ height:6, background:"#252A3A", borderRadius:99 }}>
        <div style={{ height:"100%", width:pct+"%", background:color, borderRadius:99, transition:"width 0.8s" }} />
      </div>
    </div>
  );
}

// ── TCO Calculator ───────────────────────────────────────────────────────────

function TCOSection({ tcoData, tco, setTco, useCase, isEvangelist }) {
  const winner = tcoData[0];
  const claudeRow = tcoData.find(r => r.id === "claude");
  const tcoMax = Math.max(...tcoData.map(r => r.totalTco));
  const claudeWins = winner.id === "claude";
  const claudeVsWinner = claudeRow && !claudeWins ? claudeRow.totalTco - winner.totalTco : 0;
  const winnerVsClaude = claudeRow && claudeWins ? (tcoData[1]?.totalTco || 0) - winner.totalTco : 0;

  return (
    <div style={{ ...surface }}>
      <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between", marginBottom:6 }}>
        <span style={{ ...secLabel, marginBottom:0 }}>
          {isEvangelist ? "The hidden cost of going cheap" : "True cost of ownership"}
        </span>
        <span style={{ fontSize:10, color:"#3A3F55", fontStyle:"italic" }}>
          Vectara HHEM + AA-Omniscience + SWE-bench, 2025-26
        </span>
      </div>

      <p style={{ fontSize:13, color:"#9AA0B8", marginBottom:18, lineHeight:1.65 }}>
        {isEvangelist
          ? "API price is just the invoice. Engineer hours debugging wrong outputs and customers lost to bad answers are the real cost. Adjust the sliders for your team."
          : "API token cost is a small fraction of total spend. Factor in engineer time fixing failures and customers lost to bad outputs."}
      </p>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:18, marginBottom:22, overflow:"visible" }}>
        <Slider label="Engineer hourly rate" min={50} max={300} step={10}
          value={tco.engRate} onChange={v => setTco(t => ({...t, engRate:v}))}
          display={v => "$"+v+"/hr"} />
        <Slider label="Avg customer contract" min={100} max={5000} step={100}
          value={tco.contractValue} onChange={v => setTco(t => ({...t, contractValue:v}))}
          display={v => fmt$(v)+"/mo"} />
        <Slider label="Churn risk per failure" min={1} max={50} step={1}
          value={tco.churnProb} onChange={v => setTco(t => ({...t, churnProb:v}))}
          display={v => v+"%"} />
      </div>

      <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:18 }}>
        {tcoData.map((row, i) => {
          const isWinner = i === 0;
          const col = COLORS[row.id];
          const barPct = Math.max(3, Math.round((row.totalTco / tcoMax) * 100));
          return (
            <div key={row.id} style={{
              background: isWinner ? DIMS[row.id] : "#1A1E2E",
              border: "1px solid " + (isWinner ? col : "#252A3A"),
              borderRadius:8, padding:"12px 14px",
            }}>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:8 }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background:col, flexShrink:0 }} />
                <span style={{ fontSize:13, fontWeight:600, color:col, flex:1 }}>{NAMES[row.id]}</span>
                {isWinner && (
                  <span style={{ fontSize:10, background:col, color:"#fff", padding:"2px 8px", borderRadius:99, fontWeight:600 }}>
                    Lowest TCO
                  </span>
                )}
                <span style={{ fontFamily:"monospace", fontSize:14, fontWeight:700, color: isWinner ? col : "#E8EAF2" }}>
                  {fmt$(row.totalTco)}/mo
                </span>
              </div>
              <div style={{ height:4, background:"#252A3A", borderRadius:99, marginBottom:8 }}>
                <div style={{ height:"100%", width:barPct+"%", background:col, borderRadius:99, transition:"width 0.7s" }} />
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr 1fr", gap:4 }}>
                <StatRow k="API cost" v={fmt$(row.apiCost)+"/mo"} />
                <StatRow k="Hall. rate" v={fmtPct(row.hallRate)} />
                <StatRow k="Eng. time" v={fmt$(row.resolutionCost)+"/mo"} />
                <StatRow k="Churn risk" v={fmt$(row.churnCost)+"/mo"} />
              </div>
            </div>
          );
        })}
      </div>

      {claudeWins ? (
        <div style={{ padding:"14px 16px", background:"rgba(91,141,239,0.1)", border:"1px solid #5B8DEF", borderRadius:8, fontSize:13, color:"#E8EAF2", lineHeight:1.7 }}>
          <strong style={{ color:"#5B8DEF" }}>Claude has the lowest true TCO</strong> for {useCase} tasks.
          Despite higher API cost, fewer hallucinations save <strong>{fmt$(winnerVsClaude)}/mo</strong> in engineer time and churn risk vs the next option.
          The API price difference is noise. The quality difference is signal.
        </div>
      ) : (
        <div style={{ padding:"14px 16px", background:"rgba(255,255,255,0.03)", border:"1px solid #252A3A", borderRadius:8, fontSize:13, color:"#9AA0B8", lineHeight:1.7 }}>
          <strong style={{ color:COLORS[winner.id] }}>{NAMES[winner.id]}</strong> has the lowest TCO for this scenario.
          Claude would add <strong style={{ color:"#E8EAF2" }}>{fmt$(claudeVsWinner)}/mo</strong> in total cost.
          {isEvangelist && (
            <span style={{ color:"#9AA0B8" }}> That premium buys you higher output reliability — the right choice when a single bad AI response could cost you a customer worth {fmt$(tco.contractValue)}/mo.</span>
          )}
        </div>
      )}
    </div>
  );
}

// ── Claude moat ──────────────────────────────────────────────────────────────

function ClaudeMoat({ adv, isTop, isEvangelist }) {
  return (
    <div style={{ border:"1.5px solid #5B8DEF", background:"rgba(91,141,239,0.07)", borderRadius:12, padding:24 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12 }}>
        <div style={{ width:8, height:8, borderRadius:"50%", background:"#5B8DEF" }} />
        <span style={{ fontSize:11, fontWeight:600, letterSpacing:"0.07em", textTransform:"uppercase", color:"#5B8DEF" }}>
          {isEvangelist ? "Why Claude" : "Claude's competitive moat"}
        </span>
        {isTop && (
          <span style={{ marginLeft:"auto", background:"#5B8DEF", color:"#fff", fontSize:10, fontWeight:700, padding:"2px 10px", borderRadius:99 }}>
            Top pick for your constraints
          </span>
        )}
      </div>
      <div style={{ fontSize:17, fontWeight:700, color:"#5B8DEF", marginBottom:12 }}>{adv.headline}</div>
      <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
        {adv.strengths.map((s, i) => (
          <div key={i} style={{ display:"flex", gap:8, fontSize:13, color:"#9AA0B8" }}>
            <span style={{ color:"#5B8DEF", flexShrink:0, fontWeight:600 }}>→</span>
            <span>{s}</span>
          </div>
        ))}
      </div>
      <div style={{ fontSize:13, fontStyle:"italic", color:"#9AA0B8", padding:"8px 14px", borderLeft:"2px solid #5B8DEF", background:"rgba(91,141,239,0.08)", borderRadius:"0 6px 6px 0", marginBottom:12 }}>
        {adv.when_to_choose}
      </div>
      <div style={{ fontSize:13, color:"#9AA0B8", lineHeight:1.7 }}>{adv.competitive_moat}</div>
    </div>
  );
}

// ── Top 3 ────────────────────────────────────────────────────────────────────

function Top3({ top3, allOptions, isEvangelist }) {
  const [showAll, setShowAll] = useState(false);
  const t1 = top3[0];
  const t1c = COLORS[t1.id];
  const t1d = DIMS[t1.id];

  return (
    <div style={surface}>
      <span style={secLabel}>Top 3 for your constraints</span>

      <div style={{ border:"1.5px solid "+t1c, background:t1d, borderRadius:12, padding:20, marginBottom:14 }}>
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
          <span style={{ background:t1c, color:"#fff", fontSize:10, fontWeight:700, padding:"3px 10px", borderRadius:99, letterSpacing:"0.07em", textTransform:"uppercase" }}>
            #1 Best fit
          </span>
          <span style={{ fontFamily:"monospace", fontSize:11, background:t1d, color:t1c, padding:"2px 8px", borderRadius:6 }}>
            {t1.score}/100
          </span>
          {isEvangelist && t1.id !== "claude" && (
            <span style={{ marginLeft:"auto", fontSize:11, color:"#F59E0B", background:"rgba(245,158,11,0.1)", padding:"2px 10px", borderRadius:99, border:"1px solid rgba(245,158,11,0.3)" }}>
              See Claude's moat above
            </span>
          )}
        </div>
        <div style={{ fontSize:18, fontWeight:700, color:t1c, marginBottom:4 }}>{NAMES[t1.id]}</div>
        <div style={{ fontSize:13, color:"#9AA0B8", marginBottom:14 }}>{t1.best_for}</div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"6px 16px", marginBottom:14 }}>
          {[["Monthly cost",fmt$(t1.monthly_cost)],["Setup",t1.setup_weeks+"w"],["Latency",t1.latency_ms+"ms"],["Reliability",t1.reliability]].map(([k,v]) => (
            <StatRow key={k} k={k} v={v} />
          ))}
        </div>
        <div style={{ height:1, background:"#252A3A", marginBottom:12 }} />
        <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
          {t1.pros.map((p,i) => <div key={i} style={{ display:"flex", gap:6, fontSize:13 }}><span style={{ color:"#34D399", flexShrink:0 }}>+</span><span style={{ color:"#9AA0B8" }}>{p}</span></div>)}
          {t1.cons.map((c,i) => <div key={i} style={{ display:"flex", gap:6, fontSize:13 }}><span style={{ color:"#F87171", flexShrink:0 }}>−</span><span style={{ color:"#9AA0B8" }}>{c}</span></div>)}
        </div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:16 }}>
        {top3.slice(1).map((opt, i) => {
          const col = COLORS[opt.id];
          return (
            <div key={opt.id} style={{ border:"1px solid #252A3A", borderRadius:10, background:"#1A1E2E", padding:16 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8 }}>
                <span style={{ background:DIMS[opt.id], color:col, fontSize:10, fontWeight:600, padding:"2px 8px", borderRadius:99 }}>
                  #{i+2} {i===0?"Runner-up":"Alternative"}
                </span>
                <span style={{ fontFamily:"monospace", fontSize:10, color:col }}>{opt.score}/100</span>
              </div>
              <div style={{ fontSize:15, fontWeight:600, color:col, marginBottom:3 }}>{NAMES[opt.id]}</div>
              <div style={{ fontSize:12, color:"#9AA0B8", marginBottom:10, lineHeight:1.4 }}>{opt.best_for}</div>
              <div style={{ height:1, background:"#252A3A", marginBottom:10 }} />
              <StatRow k="Monthly cost" v={fmt$(opt.monthly_cost)} />
              <StatRow k="Latency" v={opt.latency_ms+"ms"} />
            </div>
          );
        })}
      </div>

      <button onClick={() => setShowAll(s => !s)}
        style={{ background:"none", border:"1px solid #252A3A", color:"#9AA0B8", borderRadius:8, padding:"7px 14px", fontSize:13, cursor:"pointer", display:"flex", alignItems:"center", gap:6 }}>
        {showAll ? "▾ Hide all options" : "▸ Show all 7 options"}
      </button>

      {showAll && (
        <div style={{ marginTop:12, display:"flex", flexDirection:"column", gap:6 }}>
          {allOptions.map(opt => (
            <div key={opt.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", borderRadius:8, border:"1px solid #252A3A", background:"#12151F" }}>
              <div style={{ width:8, height:8, borderRadius:"50%", background:COLORS[opt.id], flexShrink:0 }} />
              <span style={{ fontSize:13, fontWeight:500, color:"#E8EAF2", flex:1 }}>{NAMES[opt.id]}</span>
              <span style={{ fontFamily:"monospace", fontSize:12, color:"#9AA0B8" }}>{fmt$(opt.monthly_cost)}/mo</span>
              <span style={{ fontSize:11, fontWeight:600, color:VERDC[opt.verdict] }}>{VERDL[opt.verdict]}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [mode, setMode] = useState("founder");
  const [form, setForm] = useState({
    daily_requests:2000, budget_monthly:500, privacy_required:false,
    max_latency_ms:1000, team_size:3, has_gpu:false, use_case:"support", description:""
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tco, setTco] = useState({ engRate:150, contractValue:500, churnProb:10 });

  const set = k => v => setForm(f => ({...f, [k]:v}));
  const isEvangelist = mode === "evangelist";

  // Calculate TCO for all options
  const tcoData = useMemo(() => {
    if (!result || !result.all_options) return null;
    const rates = HALL_RATES[form.use_case] || HALL_RATES.other;
    const monthlyReqs = form.daily_requests * 30;

    return result.all_options.map(opt => {
      const hallRate = rates[opt.id] || 0.08;
      const failuresPerMonth = monthlyReqs * hallRate;
      const resolutionCost = Math.round(failuresPerMonth * (5/60) * tco.engRate);
      const escapedFailures = failuresPerMonth * 0.05;
      const churnCost = Math.round(escapedFailures * (tco.churnProb / 100) * tco.contractValue);
      const totalTco = Math.round(opt.monthly_cost + resolutionCost + churnCost);
      return { id:opt.id, apiCost:Math.round(opt.monthly_cost), hallRate, failuresPerMonth:Math.round(failuresPerMonth), resolutionCost, churnCost, totalTco };
    }).sort((a, b) => a.totalTco - b.totalTco);
  }, [result, form.use_case, form.daily_requests, tco]);

  const analyze = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await fetch("/analyze", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(form)
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail||"Failed"); }
      setResult(await res.json());
    } catch(e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const claudeIsTop = result?.top3?.[0]?.id === "claude";

  // Sections rendered in different order per mode
  const renderResults = () => {
    if (!result || !tcoData) return null;
    const adv = result.claude_advantage;
    const costMax = Math.max(...Object.values(result.cost_breakdown));
    const moat = <ClaudeMoat key="moat" adv={adv} isTop={claudeIsTop} isEvangelist={isEvangelist} />;
    const top3 = <Top3 key="top3" top3={result.top3} allOptions={result.all_options} isEvangelist={isEvangelist} />;
    const tcoSection = (
      <TCOSection key="tco" tcoData={tcoData} tco={tco} setTco={setTco}
        useCase={form.use_case} isEvangelist={isEvangelist} />
    );
    const costs = (
      <div key="costs" style={surface}>
        <span style={secLabel}>Annual API cost — all options</span>
        {Object.entries(result.cost_breakdown).map(([id,v]) => (
          <CostBar key={id} label={NAMES[id]} color={COLORS[id]} value={v} max={costMax} />
        ))}
      </div>
    );
    const timeline = (
      <div key="timeline" style={surface}>
        <span style={secLabel}>Implementation timeline</span>
        {result.implementation_timeline.map((item,i,arr) => (
          <div key={i} style={{ display:"flex", gap:10 }}>
            <div style={{ display:"flex", flexDirection:"column", alignItems:"center", paddingTop:2 }}>
              <div style={{ width:22, height:22, borderRadius:"50%", background:"#1A1E2E", border:"1px solid #252A3A", display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"monospace", fontSize:9, color:"#5B8DEF", fontWeight:600, flexShrink:0 }}>
                W{item.week}
              </div>
              {i < arr.length-1 && <div style={{ width:1, flex:1, minHeight:12, background:"#252A3A", margin:"3px 0" }} />}
            </div>
            <div style={{ fontSize:13, color:"#9AA0B8", padding:"3px 0 12px", lineHeight:1.4 }}>{item.milestone}</div>
          </div>
        ))}
      </div>
    );
    const factors = result.decision_factors?.length > 0 && (
      <div key="factors" style={surface}>
        <span style={secLabel}>Decision factors</span>
        {result.decision_factors.map((f,i) => (
          <div key={i} style={{ display:"flex", alignItems:"center", gap:10, padding:"9px 0", borderBottom:"1px solid #1A1E2E" }}>
            <span style={{ flex:1, fontSize:13, color:"#E8EAF2" }}>{f.factor}</span>
            <span style={{ fontSize:10, fontFamily:"monospace", color:"#5A6080", border:"1px solid #252A3A", padding:"2px 6px", borderRadius:4, textTransform:"uppercase" }}>{f.weight}</span>
            <span style={{ fontSize:11, fontWeight:600, color:COLORS[f.favors]||"#5A6080", minWidth:80, textAlign:"right" }}>{NAMES[f.favors]||f.favors}</span>
          </div>
        ))}
      </div>
    );

    const bottomRow = (
      <div key="bottom" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
        {costs}
        {timeline}
      </div>
    );

    return isEvangelist
      ? [moat, top3, tcoSection, bottomRow, factors]
      : [top3, tcoSection, moat, bottomRow, factors];
  };

  return (
    <div style={{ minHeight:"100vh", background:"#0B0D14" }}>
      {/* Header */}
      <header style={{ borderBottom:"1px solid #1A1E2E", padding:"0 32px", display:"flex", alignItems:"center", height:56, gap:14 }}>
        <div style={{ display:"flex", gap:5 }}>
          {["#5B8DEF","#10A37F","#8B5CF6","#F59E0B"].map(c => (
            <div key={c} style={{ width:7, height:7, borderRadius:"50%", background:c }} />
          ))}
        </div>
        <span style={{ fontWeight:700, fontSize:15, color:"#E8EAF2" }}>AI Stack Advisor</span>
        <span style={{ fontSize:13, color:"#5A6080", marginLeft:4 }}>7 options. Real TCO.</span>

        {/* Mode toggle */}
        <div style={{ marginLeft:"auto", display:"flex", background:"#12151F", border:"1px solid #252A3A", borderRadius:8, padding:3, gap:2 }}>
          {[["founder","Founder Mode"],["evangelist","Evangelist Mode"]].map(([m, label]) => (
            <button key={m} onClick={() => setMode(m)}
              style={{
                background: mode===m ? (m==="evangelist"?"#5B8DEF":"#252A3A") : "none",
                color: mode===m ? (m==="evangelist"?"#fff":"#E8EAF2") : "#5A6080",
                border:"none", borderRadius:6, padding:"5px 14px", fontSize:12,
                fontWeight: mode===m ? 600 : 400, cursor:"pointer", transition:"all 0.15s",
              }}>
              {m==="founder" ? "👤" : "🎯"} {label}
            </button>
          ))}
        </div>
      </header>

      {isEvangelist && (
        <div style={{ background:"rgba(91,141,239,0.06)", borderBottom:"1px solid rgba(91,141,239,0.2)", padding:"8px 32px", fontSize:12, color:"#5B8DEF", display:"flex", alignItems:"center", gap:8 }}>
          <span style={{ fontWeight:600 }}>Evangelist view active</span>
          <span style={{ color:"#5A6080" }}>— Claude's strengths surface first. TCO calculator included. All results remain honest.</span>
        </div>
      )}

      <div style={{ maxWidth:960, margin:"0 auto", padding:"36px 32px", display:"flex", flexDirection:"column", gap:32 }}>
        {/* Hero */}
        <div style={{ maxWidth:600 }}>
          <h1 style={{ fontWeight:700, fontSize:34, lineHeight:1.15, color:"#E8EAF2", marginBottom:10 }}>
            {isEvangelist ? "Find where Claude wins — and why" : "Which AI stack actually fits your startup?"}
          </h1>
          <p style={{ fontSize:15, color:"#9AA0B8", lineHeight:1.7 }}>
            {isEvangelist
              ? "7 options evaluated against real constraints. API cost is one factor. Hallucination rate, engineer time, and churn risk are the others."
              : "Claude, OpenAI, Gemini, Mistral, Groq, Cohere, and self-hosted Llama — evaluated on API cost and true cost of ownership."}
          </p>
        </div>

        {/* Input */}
        <div style={surface}>
          <span style={secLabel}>Your constraints</span>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:22, marginBottom:22 }}>
            <Slider label="Daily requests" min={100} max={50000} step={100} value={form.daily_requests} onChange={set("daily_requests")} display={v => v>=1000?(v/1000).toFixed(1)+"K/day":v+"/day"} />
            <Slider label="Monthly budget" min={50} max={3000} step={50} value={form.budget_monthly} onChange={set("budget_monthly")} display={v => fmt$(v)} />
            <Slider label="Max latency" min={200} max={8000} step={100} value={form.max_latency_ms} onChange={set("max_latency_ms")} display={v => v.toLocaleString()+"ms"} />
            <Slider label="Team size" min={1} max={20} step={1} value={form.team_size} onChange={set("team_size")} display={v => v+" engineer"+(v===1?"":"s")} />
          </div>
          <div style={{ display:"flex", flexDirection:"column", gap:10, marginBottom:22 }}>
            <Toggle checked={form.privacy_required} onChange={set("privacy_required")} label="Data privacy required (no external APIs)" />
            <Toggle checked={form.has_gpu} onChange={set("has_gpu")} label="Existing GPU infrastructure" />
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:22 }}>
            <div>
              <label style={{ fontSize:12, color:"#9AA0B8", fontWeight:500, display:"block", marginBottom:5 }}>Use case</label>
              <select value={form.use_case} onChange={e => set("use_case")(e.target.value)}
                style={{ width:"100%", background:"#1A1E2E", border:"1px solid #252A3A", borderRadius:8, padding:"9px 12px", color:"#E8EAF2" }}>
                <option value="support">Customer support</option>
                <option value="content">Content generation</option>
                <option value="coding">Code assistance</option>
                <option value="rag">RAG / document Q&A</option>
                <option value="classification">Classification / routing</option>
                <option value="agents">Agents / tool use</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize:12, color:"#9AA0B8", fontWeight:500, display:"block", marginBottom:5 }}>Additional context</label>
              <textarea value={form.description} onChange={e => set("description")(e.target.value)}
                rows={2} placeholder="e.g. HIPAA required, peak load 6-9pm..."
                style={{ width:"100%", background:"#1A1E2E", border:"1px solid #252A3A", borderRadius:8, padding:"9px 12px", color:"#E8EAF2", resize:"vertical", lineHeight:1.5 }} />
            </div>
          </div>
          <button onClick={analyze} disabled={loading}
            style={{ background:loading?"#252A3A":"#5B8DEF", color:loading?"#5A6080":"#fff", border:"none", borderRadius:8, padding:"11px 24px", fontSize:14, fontWeight:700, cursor:loading?"not-allowed":"pointer" }}>
            {loading ? "Analyzing all options..." : "Analyze all options →"}
          </button>
          {error && <div style={{ marginTop:12, color:"#F87171", fontSize:13, padding:"10px 14px", background:"rgba(248,113,113,0.08)", borderRadius:8, border:"1px solid rgba(248,113,113,0.2)" }}>{error}</div>}
        </div>

        {result && (
          <div style={{ display:"flex", flexDirection:"column", gap:24 }}>
            {renderResults()}
            <footer style={{ borderTop:"1px solid #1A1E2E", paddingTop:20, display:"flex", justifyContent:"space-between", fontSize:12, color:"#5A6080" }}>
              <span>Built by Paul Maclean · github.com/PaulMack430</span>
              <span>Powered by claude-sonnet-4-6</span>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
}
