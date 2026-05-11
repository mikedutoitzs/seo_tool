import { useState, useMemo } from "react";
import { 
  Search, 
  Globe, 
  BarChart3, 
  Target, 
  TrendingUp, 
  MapPin, 
  ExternalLink, 
  LayoutDashboard,
  Shield,
  Loader2,
  ChevronRight,
  Monitor
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { GoogleGenAI, Type } from "@google/genai";
import { DomainMetrics, KeywordResult, SerpResult, CompetitionData, CompetitorInfo } from "./types";

// Initialize AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [domain, setDomain] = useState("");
  const [location, setLocation] = useState("United States");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [metrics, setMetrics] = useState<DomainMetrics | null>(null);
  const [keywords, setKeywords] = useState<KeywordResult[]>([]);
  const [serp, setSerp] = useState<SerpResult[]>([]);
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(null);
  const [trackedCompetitors, setTrackedCompetitors] = useState<string[]>([]);
  const [allMappedCompetitors, setAllMappedCompetitors] = useState<CompetitorInfo[]>([]);
  const [excludedCompetitors, setExcludedCompetitors] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedMatrixKeywords, setSelectedMatrixKeywords] = useState<string[]>([]);
  const [competitionData, setCompetitionData] = useState<CompetitionData[]>([]);
  const [competing, setCompeting] = useState(false);

  const handleAnalyze = async () => {
    if (!domain) return;
    setLoading(true);
    setError(null);
    setTrackedCompetitors([]);
    setAllMappedCompetitors([]);
    setExcludedCompetitors([]);
    setCompetitionData([]);
    setSelectedMatrixKeywords([]);
    try {
      // Step 1: Broad Domain Analysis
      const analysisResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Analyze the SEO landscape for "${domain}" in "${location}". 
        Provide realistic metrics and ranking keywords.
        Focus on the specific industry/niche of the domain (e.g., if it sells water filters, focus on hydration/filtration).
        Also identify 8-10 direct commercial competitors (brands, ecommerce, or b2b sites). 
        Categorize each competitor as 'ecommerce', 'b2b', or 'brand'.
        IMPORTANT: Do NOT include news sites, social media, or aggregator platforms (like Reddit, Pinterest, Amazon, Yelp, etc.).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              metrics: {
                type: Type.OBJECT,
                properties: {
                  da: { type: Type.NUMBER },
                  pa: { type: Type.NUMBER },
                  link_count: { type: Type.NUMBER }
                },
                required: ["da", "pa", "link_count"]
              },
              keywords: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    keyword: { type: Type.STRING },
                    rank: { type: Type.NUMBER },
                    volume: { type: Type.NUMBER },
                    difficulty: { type: Type.NUMBER }
                  },
                  required: ["keyword", "rank", "volume", "difficulty"]
                }
              },
              competitors: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    domain: { type: Type.STRING },
                    type: { type: Type.STRING, enum: ["ecommerce", "b2b", "brand", "other"] }
                  },
                  required: ["domain", "type"]
                }
              }
            },
            required: ["metrics", "keywords", "competitors"]
          }
        }
      });

      const data = JSON.parse(analysisResponse.text);
      setMetrics(data.metrics);
      setKeywords(data.keywords);
      setAllMappedCompetitors(data.competitors);
      setTrackedCompetitors(data.competitors.slice(0, 3).map((c: any) => c.domain));
      // Auto-select top 5 keywords for matrix
      setSelectedMatrixKeywords(data.keywords.slice(0, 5).map((k: any) => k.keyword));

      // Step 2: Initial SERP for top keyword
      if (data.keywords.length > 0) {
        const topKw = data.keywords[0].keyword;
        setSelectedKeyword(topKw);
        await fetchSerp(topKw);
      }
    } catch (err: any) {
      console.error(err);
      setError("Strategic audit engine failed to initialize. Please verify connectivity.");
    } finally {
      setLoading(false);
    }
  };

  const fetchSerp = async (kw: string) => {
    try {
      const serpResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Generate a simulated Google SERP result list for the keyword "${kw}" in "${location}". 
        Provide 10 high-quality, realistic results (titles, snippets, and domains).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                position: { type: Type.NUMBER },
                title: { type: Type.STRING },
                link: { type: Type.STRING },
                snippet: { type: Type.STRING }
              },
              required: ["position", "title", "link", "snippet"]
            }
          }
        }
      });

      const serpData = JSON.parse(serpResponse.text);
      setSerp(serpData);
    } catch (err) {
      console.error("SERP Generation Error:", err);
    }
  };

  const computeCompetitiveMatrix = async () => {
    if (!trackedCompetitors.length || !selectedMatrixKeywords.length) return;
    setCompeting(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Compare the main domain "${domain}" with competitors: ${trackedCompetitors.join(', ')}.
        For EACH keyword in this list: ${selectedMatrixKeywords.join(', ')}.
        Determine the realistic Google Search position for each competitor and the main domain in "${location}".
        Also provide a Domain Authority (DA) for each competitor.
        
        Strictly evaluate based on brand/ecommerce presence. Do not include news or aggregators in your logic.
        Return a JSON array where each object corresponds to a competitor and includes their DA and a map of { keyword: rank }.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                domain: { type: Type.STRING },
                da: { type: Type.NUMBER },
                rankings: {
                  type: Type.OBJECT,
                  additionalProperties: { type: Type.NUMBER }
                }
              },
              required: ["domain", "da", "rankings"]
            }
          }
        }
      });

      const data = JSON.parse(response.text);
      setCompetitionData(data);
    } catch (err) {
      console.error("Competition Analysis Error:", err);
    } finally {
      setCompeting(false);
    }
  };

  const toggleMatrixKeyword = (kw: string) => {
    setSelectedMatrixKeywords(prev => 
      prev.includes(kw) ? prev.filter(k => k !== kw) : [...prev, kw]
    );
  };

  const toggleCompetitor = (comp: string) => {
    setTrackedCompetitors(prev => 
      prev.includes(comp) ? prev.filter(c => c !== comp) : [...prev, comp]
    );
  };

  const handleKeywordSelect = async (kw: string) => {
    setSelectedKeyword(kw);
    setLoading(true);
    await fetchSerp(kw);
    setLoading(false);
  };

  const competitors = useMemo(() => {
    return allMappedCompetitors.filter(c => {
      const notExcluded = !excludedCompetitors.includes(c.domain);
      const matchesCategory = selectedCategory === "all" || c.type === selectedCategory;
      return notExcluded && matchesCategory;
    });
  }, [allMappedCompetitors, excludedCompetitors, selectedCategory]);

  const excludeCompetitor = (domain: string) => {
    setExcludedCompetitors(prev => [...prev, domain]);
    setTrackedCompetitors(prev => prev.filter(d => d !== domain));
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-[#fafafa] font-sans overflow-x-hidden relative">
      <div className="accent-glow top-0 right-0" />
      <div className="accent-glow bottom-0 left-0 opacity-50" />

      {/* Sidebar Navigation */}
      <aside className="fixed left-0 top-0 h-full w-64 bg-zinc-950/50 border-r border-zinc-800 hidden lg:flex flex-col z-20 backdrop-blur-md">
          <div className="p-6 border-b border-zinc-800 flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center font-bold text-white shadow-[0_0_15px_rgba(79,70,229,0.3)]">
            N
          </div>
          <span className="text-lg font-bold tracking-tight text-white italic">NexusCore</span>
        </div>
        
        <nav className="flex-1 p-6 space-y-8 mt-4">
          <div className="space-y-4">
            <label className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Analysis Parameters</label>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 font-medium">Identity Root</label>
                <div className="relative">
                  <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input 
                    type="text"
                    placeholder="enter-domain.com"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-sm text-zinc-100 focus:ring-1 focus:ring-indigo-500/50 focus:outline-none transition-all placeholder:text-zinc-600"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 font-medium">Geographic Vector</label>
                <div className="relative">
                  <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input 
                    type="text"
                    placeholder="Global/United States"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-sm text-zinc-100 focus:ring-1 focus:ring-indigo-500/50 focus:outline-none transition-all placeholder:text-zinc-600"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <button 
            onClick={handleAnalyze}
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg py-2.5 font-semibold text-sm transition-all shadow-lg shadow-indigo-900/20 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="animate-spin" size={16} /> : "Compute Insights"}
          </button>
        </nav>

        <div className="p-6 border-t border-zinc-800 bg-zinc-950/80">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
              <Shield size={14} className="text-indigo-400" />
            </div>
            <div>
              <div className="text-xs font-bold text-zinc-300 uppercase tracking-tighter">Nexus Engine</div>
              <div className="text-[10px] text-emerald-500 font-bold flex items-center gap-1">
                <div className="w-1 h-1 rounded-full bg-emerald-500" />
                ACTIVE
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="lg:ml-64 p-6 lg:p-10">
        <div className="max-w-7xl mx-auto">
          <header className="flex justify-between items-end mb-8">
            <div className="space-y-1">
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-white font-display">Nexus Tactical Audit</h1>
              <p className="text-zinc-500 text-sm">{domain ? `Live Metrics for ${domain}` : 'Real-time competitive intelligence dashboard'}</p>
            </div>
            <div className="hidden sm:flex gap-2">
              <div className="px-3 py-1 bg-zinc-800 border border-zinc-700 text-zinc-300 rounded-full text-[10px] font-bold tracking-wider uppercase">
                Nexus v3.1
              </div>
            </div>
          </header>

          {error && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-rose-500/10 border border-rose-500/20 text-rose-400 px-4 py-3 rounded-xl mb-8 text-sm flex items-center gap-2"
            >
              <Shield size={16} />
              {error}
            </motion.div>
          )}

          {/* Bento Grid Layout */}
          <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-4 gap-4 auto-rows-min mb-4">
            {/* Metric Cards */}
            <div className="bento-card col-span-1 flex flex-col justify-between group">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-4">Domain Authority</span>
              <div className="flex items-end gap-2 mb-4">
                <span className="text-4xl font-bold text-indigo-400 tracking-tighter">{metrics?.da || 0}</span>
                <span className="text-zinc-600 text-sm mb-1">/ 100</span>
              </div>
              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${metrics?.da || 0}%` }}
                  className="h-full bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.5)]"
                />
              </div>
            </div>

            <div className="bento-card col-span-1 flex flex-col justify-between group">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-4">Page Authority</span>
              <div className="flex items-end gap-2 mb-4">
                <span className="text-4xl font-bold text-blue-400 tracking-tighter">{metrics?.page_authority || 0}</span>
              </div>
              <div className="text-[10px] text-blue-500/80 font-bold uppercase tracking-wide">
                Home Page Potential
              </div>
            </div>

            <div className="bento-card col-span-1 flex flex-col justify-between group">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-4">Total Links</span>
              <div className="flex items-end gap-2 mb-4">
                <span className="text-4xl font-bold text-emerald-400 tracking-tighter">
                  {metrics?.link_count ? 
                    (metrics.link_count >= 1000 ? `${(metrics.link_count/1000).toFixed(1)}k` : metrics.link_count) 
                    : '0'
                  }
                </span>
              </div>
              <div className="text-[10px] text-emerald-500/80 font-bold uppercase tracking-wide">
                Root Domain Backlinks
              </div>
            </div>

            {/* Competitors Summary */}
            <div className="bento-card col-span-1 row-span-2 flex flex-col">
              <div className="flex flex-col mb-4">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Market Rivals</span>
                  {allMappedCompetitors.length > 0 && (
                    <span className="text-[8px] font-mono text-zinc-600">
                      {competitors.length} Found
                    </span>
                  )}
                </div>
                <span className="text-[9px] text-zinc-600 font-medium pb-2">Direct Brands Only</span>
                
                {/* Category Filter */}
                <div className="flex gap-1 mb-2 overflow-x-auto custom-scrollbar no-scrollbar py-1">
                   {['all', 'ecommerce', 'b2b', 'brand'].map(cat => (
                     <button 
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`text-[8px] px-1.5 py-0.5 rounded uppercase font-bold tracking-tighter transition-all ${selectedCategory === cat ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300'}`}
                     >
                       {cat}
                     </button>
                   ))}
                </div>
              </div>
              
              <div className="flex-1 flex flex-wrap gap-1.5 content-start overflow-y-auto custom-scrollbar pr-1">
                {competitors.map((comp, i) => (
                  <div key={i} className="group relative flex-shrink-0">
                    <button 
                      onClick={() => toggleCompetitor(comp.domain)}
                      className={`px-2 py-1 border rounded text-[9px] font-medium transition-all flex items-center gap-1.5 ${
                        trackedCompetitors.includes(comp.domain) 
                          ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300' 
                          : 'bg-zinc-800/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <span className={`w-1 h-1 rounded-full ${comp.type === 'ecommerce' ? 'bg-orange-400' : comp.type === 'b2b' ? 'bg-blue-400' : 'bg-emerald-400'}`} />
                      {comp.domain}
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); excludeCompetitor(comp.domain); }}
                      className="absolute -top-1 -right-1 w-3 h-3 bg-zinc-800 border border-zinc-700 rounded-full flex items-center justify-center text-[7px] text-zinc-500 hover:bg-rose-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {competitors.length === 0 && <span className="text-[10px] text-zinc-600 font-medium italic p-2">No matches...</span>}
              </div>

              {trackedCompetitors.length > 0 && (
                <button 
                  onClick={computeCompetitiveMatrix}
                  disabled={competing || selectedMatrixKeywords.length === 0}
                  className="mt-4 text-[10px] font-bold text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5 uppercase tracking-tighter disabled:opacity-30 border border-indigo-500/10 rounded-lg py-2.5 px-3 bg-indigo-500/5 group"
                >
                  {competing ? <Loader2 size={10} className="animate-spin" /> : <TrendingUp size={10} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />}
                  Compute Matrix
                </button>
              )}
            </div>

            {/* Competitive Matrix SECTION - Full Width */}
            <AnimatePresence>
              {competitionData.length > 0 && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="col-span-full"
                >
                  <div className="bento-card w-full overflow-hidden flex flex-col bg-zinc-900/40">
                    <div className="flex justify-between items-center mb-6">
                      <div className="flex items-center gap-2">
                        <Target size={14} className="text-indigo-400" />
                        <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Competitive Gap Analysis Matrix</span>
                      </div>
                      <div className="flex gap-4 items-center">
                         <div className="flex items-center gap-1.5">
                           <div className="w-2 h-2 rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
                           <span className="text-[10px] text-zinc-400 uppercase font-bold">{domain}</span>
                         </div>
                         <div className="h-4 w-px bg-zinc-800" />
                         <span className="text-[10px] text-zinc-600 font-mono">Aggregated via Nexus Intelligence</span>
                      </div>
                    </div>
                    
                    <div className="overflow-x-auto custom-scrollbar">
                      <table className="w-full text-left text-sm border-separate border-spacing-y-2">
                         <thead>
                           <tr className="text-[10px] uppercase font-bold text-zinc-500">
                             <th className="pb-3 px-2">Market Vector (Keyword)</th>
                             <th className="pb-3 px-2 text-center bg-indigo-500/10 rounded-t-lg border-x border-t border-indigo-500/20">{domain} <span className="text-zinc-600 ml-1 ml-1 text-[8px]">DA {metrics?.da}</span></th>
                             {competitionData.map((comp, idx) => (
                               <th key={idx} className="pb-3 px-2 text-center">{comp.domain} <span className="text-zinc-600 ml-1 text-[8px]">DA {comp.da}</span></th>
                             ))}
                           </tr>
                         </thead>
                         <tbody className="text-zinc-300">
                           {keywords.filter(kw => selectedMatrixKeywords.includes(kw.keyword || (kw as any).term)).map((kw, idx) => (
                             <tr key={idx} className="group hover:bg-zinc-800/40 transition-all">
                               <td className="py-3 px-3 font-medium text-zinc-400 border-l border-zinc-800/50 rounded-l-lg bg-zinc-900/20 group-hover:text-white">
                                 {kw.keyword}
                               </td>
                               <td className="py-3 px-2 text-center bg-indigo-500/5 border-x border-indigo-500/10">
                                 <span className={`text-[11px] font-bold ${kw.rank <= 10 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                                   Rank #{kw.rank}
                                 </span>
                               </td>
                               {competitionData.map((comp, cIdx) => {
                                 const rank = comp.rankings[kw.keyword] || 100;
                                 const isLast = cIdx === competitionData.length - 1;
                                 return (
                                   <td key={cIdx} className={`py-3 px-2 text-center bg-zinc-900/10 ${isLast ? 'rounded-r-lg' : ''}`}>
                                     <span className={`text-[11px] font-bold ${rank <= 10 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                                       #{rank > 99 ? '99+' : rank}
                                     </span>
                                   </td>
                                 );
                               })}
                             </tr>
                           ))}
                         </tbody>
                      </table>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Keywords Table - Large Bento Column */}
            <div className="bento-card col-span-1 md:col-span-2 lg:col-span-2 row-span-4 overflow-hidden flex flex-col">
              <div className="flex justify-between items-center mb-6">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Ranking Keywords</span>
                <span className="text-[10px] text-zinc-600 font-mono">TOP 50</span>
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <table className="w-full text-left text-sm border-separate border-spacing-y-2">
                  <thead className="sticky top-0 bg-[#18181b] z-10">
                    <tr className="text-[10px] uppercase font-bold text-zinc-500 border-b border-zinc-800">
                      <th className="pb-3 px-1 text-center font-black">Audit</th>
                      <th className="pb-3 px-1">Keyword</th>
                      <th className="pb-3 px-1">Pos</th>
                      <th className="pb-3 px-1 text-right">Vol</th>
                      <th className="pb-3 px-1 text-right">Diff</th>
                    </tr>
                  </thead>
                  <tbody className="text-zinc-300">
                    {keywords.map((kw, idx) => {
                      const keywordValue = kw.keyword || (kw as any).term;
                      const isSelected = selectedKeyword === keywordValue;
                      const inMatrix = selectedMatrixKeywords.includes(keywordValue);
                      return (
                        <tr 
                          key={idx} 
                          className={`group cursor-pointer transition-all ${isSelected ? 'bg-indigo-500/10' : 'hover:bg-zinc-800/50'}`}
                        >
                          <td className="py-2.5 px-2 text-center" onClick={(e) => { e.stopPropagation(); toggleMatrixKeyword(keywordValue); }}>
                             <div className={`w-3 h-3 mx-auto rounded-sm border transition-all flex items-center justify-center ${inMatrix ? 'bg-indigo-600 border-indigo-600' : 'border-zinc-700'}`}>
                                {inMatrix && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                             </div>
                          </td>
                          <td className="py-2.5 px-2 font-medium group-hover:text-white truncate max-w-[150px]" onClick={() => handleKeywordSelect(keywordValue)}>
                            {keywordValue}
                          </td>
                          <td className="py-2.5 px-2" onClick={() => handleKeywordSelect(keywordValue)}>
                            <span className={`text-[11px] font-bold ${(kw as any).rank_absolute || kw.rank <= 3 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                              {(kw as any).rank_absolute || kw.rank || idx + 1}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-xs text-zinc-400" onClick={() => handleKeywordSelect(keywordValue)}>
                            {(kw.volume || (kw as any).monthly_volume || 0).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-2 text-right rounded-r-lg font-mono text-xs" onClick={() => handleKeywordSelect(keywordValue)}>
                            <span className={(kw.difficulty || (kw as any).keyword_difficulty) > 60 ? 'text-rose-400' : 'text-amber-400'}>
                              {kw.difficulty || (kw as any).keyword_difficulty || 0}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {!loading && keywords.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-20 text-center text-zinc-600 italic text-xs">
                          Launch engine for insights
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Live SERP Visualizer - Large Bento Column */}
            <div className="bento-card col-span-1 md:col-span-2 lg:col-span-2 row-span-4 flex flex-col bg-zinc-950/80">
              <div className="flex items-center justify-between mb-6">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Live SERP: {selectedKeyword || "Select Keyword"}
                </span>
                <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
              </div>
              
              <div className="flex-1 space-y-4 overflow-y-auto custom-scrollbar relative pr-2">
                {loading && (
                  <div className="absolute inset-0 bg-zinc-950/60 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="animate-spin text-indigo-500" size={24} />
                    <span className="text-[10px] tracking-widest text-zinc-500 font-bold">ANALYZING ENGINE</span>
                  </div>
                )}
                
                {serp.map((res, i) => (
                  <motion.div 
                    key={i}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl flex gap-4 group hover:border-zinc-700 transition-all shadow-sm"
                  >
                    <div className="text-zinc-700 group-hover:text-indigo-400 font-black text-xl leading-none transition-colors">
                      {res.position < 10 ? `0${res.position}` : res.position}
                    </div>
                    <div className="min-w-0">
                      <a 
                        href={res.link} 
                        target="_blank" 
                        rel="referrer" 
                        className="text-blue-400 text-sm font-semibold hover:underline block truncate mb-1"
                      >
                        {res.title}
                      </a>
                      <div className="text-zinc-600 text-[10px] font-mono truncate mb-2">
                        {res.link}
                      </div>
                      <p className="text-zinc-400 text-[11px] leading-relaxed line-clamp-2">
                        {res.snippet}
                      </p>
                    </div>
                  </motion.div>
                ))}

                {!loading && serp.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-700 border border-zinc-800 border-dashed rounded-2xl p-10">
                    <Monitor size={32} className="mb-4 opacity-20" />
                    <p className="text-xs font-medium uppercase tracking-widest opacity-50">Local SERP Unavailable</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #27272a;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #3f3f46;
        }
      `}</style>
    </div>
  );
}
