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
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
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
  const [mainDomainMatrixRanks, setMainDomainMatrixRanks] = useState<Record<string, number>>({});
  const [competing, setCompeting] = useState(false);
  const [verifyingCompetitor, setVerifyingCompetitor] = useState<string | null>(null);

  interface SavedDomain {
    domain: string;
    da?: number;
    rankings: Record<string, number>;
  }
  const [savedDomains, setSavedDomains] = useState<SavedDomain[]>([]);

  const handleSaveDomainSlot = (domainToSave: string, da: number | undefined, rankings: Record<string, number>) => {
    setSavedDomains(prev => {
      if (prev.length >= 10 && !prev.some(d => d.domain === domainToSave)) return prev;
      if (prev.some(d => d.domain === domainToSave)) {
         return prev.map(d => d.domain === domainToSave ? { ...d, da, rankings: { ...d.rankings, ...rankings } } : d);
      }
      return [...prev, { domain: domainToSave, da, rankings: { ...rankings } }];
    });
  };

  const handleRemoveSavedDomain = (domainToRemove: string) => {
    setSavedDomains(prev => prev.filter(d => d.domain !== domainToRemove));
  };

  const handleAnalyze = async () => {
    if (!domain) return;
    setLoading(true);
    setError(null);
    setTrackedCompetitors([]);
    setAllMappedCompetitors([]);
    setExcludedCompetitors([]);
    setCompetitionData([]);
    setMainDomainMatrixRanks({});
    setSelectedMatrixKeywords([]);
    try {
      // Step 1: Broad Domain Analysis
      const analysisResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Analyze the real SEO landscape for the domain "${domain}" in the geographic location "${location}". 
        Use Google Search to find real metrics (like estimated Domain Authority) and actual ranking keywords for "${domain}" in "${location}".
        Focus on the specific industry/niche of the domain (e.g., if it sells water filters, focus on hydration/filtration).
        Also identify 8-10 direct commercial competitors (brands, ecommerce, or b2b sites) that actually rank for similar keywords. 
        Categorize each competitor as 'ecommerce', 'b2b', or 'brand'.
        IMPORTANT: Do NOT include news sites, social media, or aggregator platforms (like Reddit, Pinterest, Amazon, Yelp, etc.).`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
        contents: `Perform an actual search on Google to find the live organic search results for the keyword "${kw}" targeting searchers specifically in "${location}".
        Analyze the retrieved search index listings carefully to populate the top 10 search result links.
        Provide accurate ranking positions (1 to 10), titles, target links, and descriptive snippets matching the real Google search results.`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
      // Limit to prevent excessive token output/JSON parsing failures
      const effectiveKeywords = selectedMatrixKeywords.slice(0, 15);
      
      // Combine tracked competitors and saved domains for analysis so saved domains stay updated with new keywords
      const allToCheck = Array.from(new Set([...trackedCompetitors, ...savedDomains.map(sd => sd.domain)])).slice(0, 10);

      const response = await ai.models.generateContent({ 
        model: "gemini-3-flash-preview",
        contents: `You are an SEO rank auditing agent. Perform a series of live Google searches for the following market keywords targeting user queries in "${location}": ${effectiveKeywords.join(', ')}.
        Identify the actual real-world organic ranking engine positions for the main domain "${domain}" and are relative comparison domains: ${allToCheck.join(', ')}.
        Determine where each of these domains actually positions (1 through 99, use 99 if not found in search results or unranked) for each of these keywords using the search grounding engine.
        Also provide a Domain Authority (DA) estimation reflecting their actual SEO footprint.
        
        Strictly evaluate based on brand/ecommerce presence. Do not include news or aggregators in your logic.
        Return a JSON object containing:
        1. "mainRanks": A map of { keyword: rank } representing the actual SERP positions for "${domain}".
        2. "competitors": A JSON array where each object corresponds to an evaluated domain and includes their domain, da, and a map of { keyword: rank } representing their actual Google SERP ranking positions.`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mainRanks: {
                type: Type.OBJECT,
                additionalProperties: { type: Type.NUMBER }
              },
              competitors: {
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
            },
            required: ["mainRanks", "competitors"]
          }
        }
      });
      
      const rawText = response.text || "";
      if (!rawText) throw new Error("Empty response from AI engine");
      
      try {
        const data = JSON.parse(rawText);
        setCompetitionData(data.competitors.filter((c: any) => trackedCompetitors.some(tc => tc.toLowerCase() === c.domain.toLowerCase())));
        setMainDomainMatrixRanks(data.mainRanks);
        
        // Also update saved domains so their rankings persist/update for current keywords
        setSavedDomains(prev => prev.map(sd => {
          const compMatch = data.competitors.find((c: any) => 
             c.domain.toLowerCase() === sd.domain.toLowerCase() || 
             c.domain.toLowerCase().includes(sd.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
             sd.domain.toLowerCase().includes(c.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
          );
          if (compMatch) {
             return { ...sd, da: compMatch.da || sd.da, rankings: { ...sd.rankings, ...compMatch.rankings } };
          }
          return sd;
        }));
      } catch (parseErr) {
        console.error("Malformed JSON detected. Truncating large response logs.");
        console.log("Raw Response start:", rawText.slice(0, 500));
        console.log("Raw Response end:", rawText.slice(-500));
        throw new Error("Complex analysis output was malformed. Try reducing the number of competitors.");
      }
    } catch (err: any) {
      console.error("Competition Analysis Error:", err);
      setError(err?.message || "Market synchronization failed.");
    } finally {
      setCompeting(false);
    }
  };

  const handleVerifyCompetitorSerp = async (compDomain: string) => {
    if (!selectedMatrixKeywords.length || !domain) return;
    setVerifyingCompetitor(compDomain);
    
    try {
      const effectiveKeywords = selectedMatrixKeywords.slice(0, 15);
      
      const response = await ai.models.generateContent({ 
        model: "gemini-3-flash-preview",
        contents: `Perform a strict live Google SERP ranking lookup and Domain Authority verification for competitor "${compDomain}" compared strictly against the main domain "${domain}" in location "${location}".
        Conduct searches for these exact organic queries: ${effectiveKeywords.join(', ')}.
        Determine their actual live Google Search organic ranking positions using search grounding indices.
        Return a JSON object containing:
        1. "da": The Domain Authority of "${compDomain}".
        2. "rankings": A map of { keyword: rank } representing the actual live SERP organic ranking position for "${compDomain}".
        3. "mainRanks": A map of { keyword: rank } representing the actual live SERP organic ranking position for "${domain}".`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              da: { type: Type.NUMBER },
              rankings: {
                type: Type.OBJECT,
                additionalProperties: { type: Type.NUMBER }
              },
              mainRanks: {
                type: Type.OBJECT,
                additionalProperties: { type: Type.NUMBER }
              }
            },
            required: ["da", "rankings", "mainRanks"]
          }
        }
      });
      
      const rawText = response.text || "";
      if (rawText) {
        const data = JSON.parse(rawText);
        setMainDomainMatrixRanks(prev => ({
          ...prev,
          ...(data.mainRanks || {})
        }));
        
        setCompetitionData(prev => {
          const newData = [...prev];
          const existingIdx = newData.findIndex(c => 
            c.domain.toLowerCase() === compDomain.toLowerCase() || 
            c.domain.toLowerCase().includes(compDomain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
            compDomain.toLowerCase().includes(c.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
          );
          
          if (existingIdx !== -1) {
            newData[existingIdx] = {
              ...newData[existingIdx],
              da: data.da,
              rankings: { ...newData[existingIdx].rankings, ...data.rankings }
            };
          } else {
            newData.push({
              domain: compDomain,
              da: data.da,
              rankings: data.rankings
            });
          }
          return newData;
        });
        
        setSavedDomains(prev => prev.map(sd => {
          if (
             sd.domain.toLowerCase() === compDomain.toLowerCase() || 
             sd.domain.toLowerCase().includes(compDomain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
             compDomain.toLowerCase().includes(sd.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
          ) {
             return { ...sd, da: data.da || sd.da, rankings: { ...sd.rankings, ...data.rankings } };
          }
          return sd;
        }));
      }
    } catch (err) {
      console.error("Verification failed for", compDomain, err);
    } finally {
      setVerifyingCompetitor(null);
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
              {trackedCompetitors.length > 0 && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="col-span-full"
                >
                  <div className="bento-card w-full overflow-hidden flex flex-col bg-zinc-900/40">
                    <div className="flex justify-between items-center mb-6">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2 mb-1">
                          <Target size={14} className="text-indigo-400" />
                          <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Competitive Gap Analysis Matrix</span>
                        </div>
                        <span className="text-[9px] text-zinc-600 font-medium italic">Relative SERP positioning & market share delta</span>
                      </div>
                      <div className="flex gap-4 items-center">
                         <div className="flex items-center gap-1.5">
                           <div className="w-2 h-2 rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
                           <span className="text-[10px] text-zinc-400 uppercase font-black tracking-tight">{domain}</span>
                         </div>
                         <div className="h-4 w-px bg-zinc-800" />
                         <span className="text-[10px] text-zinc-600 font-mono">Real-time Attribution</span>
                      </div>
                    </div>
                    
                    <div className="overflow-x-auto custom-scrollbar no-scrollbar-x">
                      <table className="w-full text-left text-sm border-separate border-spacing-y-1.5">
                         <thead>
                           <tr className="text-[10px] uppercase font-bold text-zinc-500">
                             <th className="pb-3 px-3 min-w-[200px] font-black italic text-indigo-400/50">Market Vector</th>
                             <th className="pb-3 px-3 text-center bg-indigo-600/20 rounded-t-xl border-x border-t border-indigo-500/40 min-w-[120px] shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
                               <div className="flex flex-col items-center gap-1.5">
                                 <div className="truncate max-w-[100px] mx-auto">{domain}</div>
                                 <div className="text-zinc-400 mt-1 text-[7px] tracking-widest opacity-70 font-mono font-medium">CORE • DA {metrics?.da}</div>
                                 <button 
                                   onClick={() => handleSaveDomainSlot(domain, metrics?.da, mainDomainMatrixRanks)}
                                   disabled={savedDomains.some(d => d.domain === domain) || savedDomains.length >= 10}
                                   className="mt-1 text-[7px] bg-indigo-500/20 border border-indigo-500/30 hover:bg-indigo-500/40 text-indigo-300 disabled:opacity-50 transition-all uppercase font-black tracking-widest px-2 py-1 rounded-sm w-full text-center"
                                 >
                                   {savedDomains.some(d => d.domain === domain) ? 'Saved' : 'Save to Slot'}
                                 </button>
                               </div>
                             </th>
                             {savedDomains.map((savedDoc, idx) => (
                               <th key={`saved-head-${idx}`} className="pb-3 px-3 text-center bg-emerald-600/10 border-x border-t border-emerald-500/30 min-w-[120px] group relative">
                                 <div className="flex flex-col items-center gap-1.5">
                                   <div className="truncate max-w-[100px] mx-auto text-emerald-100">{savedDoc.domain}</div>
                                   <div className="text-emerald-500/70 mt-0.5 text-[7px] tracking-tighter uppercase font-mono font-bold">DA {savedDoc.da || '--'}</div>
                                   <div className="flex w-full gap-1 mt-1">
                                     <div className="text-[7px] bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 uppercase font-black px-2 py-1 flex-1 text-center rounded-sm">Slot {idx + 1}</div>
                                     <button onClick={() => handleRemoveSavedDomain(savedDoc.domain)} className="text-[7px] bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/30 text-rose-400 uppercase font-black px-2 py-1 rounded-sm transition-colors">X</button>
                                   </div>
                                 </div>
                               </th>
                             ))}
                           {trackedCompetitors.map((compDomain, idx) => {
                             const comp = competitionData.find(c => 
                               c.domain.toLowerCase() === compDomain.toLowerCase() || 
                               c.domain.toLowerCase().includes(compDomain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
                               compDomain.toLowerCase().includes(c.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
                             );
                             const isVerifying = verifyingCompetitor === compDomain;
                             return (
                               <th key={idx} className="pb-3 px-3 text-center min-w-[120px] group relative">
                                 <div className="flex flex-col items-center gap-1.5">
                                   <div className="truncate max-w-[100px] mx-auto group-hover:text-white transition-colors">{compDomain}</div>
                                   <div className="text-zinc-600 mt-0.5 text-[7px] tracking-tighter uppercase font-mono font-bold">DA {comp?.da || '--'}</div>
                                   <button 
                                     onClick={() => handleVerifyCompetitorSerp(compDomain)}
                                     disabled={isVerifying}
                                     className="mt-1 text-[7px] bg-zinc-800/40 border border-zinc-800 hover:bg-indigo-500/20 hover:border-indigo-500/30 text-zinc-400 hover:text-indigo-300 transition-all uppercase font-black tracking-widest px-2 py-1 rounded-sm w-full flex items-center justify-center gap-1"
                                   >
                                     {isVerifying && <Loader2 size={8} className="animate-spin text-indigo-400" />}
                                     {isVerifying ? 'Verifying' : 'Verify SERP'}
                                   </button>
                                 </div>
                               </th>
                             );
                           })}
                           </tr>
                         </thead>
                         <tbody className="text-zinc-300">
                           {keywords.filter(kw => selectedMatrixKeywords.includes(kw.keyword || (kw as any).term)).map((kw, idx) => {
                             const keywordValue = kw.keyword || (kw as any).term;
                             const currentMainRank = mainDomainMatrixRanks[keywordValue] || kw.rank;
                             
                             const isLeader = !competitionData.some(comp => (comp.rankings[keywordValue] || 99) < currentMainRank) && !savedDomains.some(sd => (sd.rankings[keywordValue] || 99) < currentMainRank);

                             const getHeatmapColor = (rank: number) => {
                               if (rank <= 3) return 'bg-emerald-500/10 border-emerald-500/30';
                               if (rank <= 10) return 'bg-emerald-500/5 border-emerald-500/20';
                               if (rank <= 20) return 'bg-amber-500/5 border-amber-500/20';
                               return 'bg-zinc-900/40 border-zinc-800/50';
                             };

                             return (
                               <tr key={idx} className="group/row">
                                 <td className="py-4 px-4 font-mono text-[11px] font-bold text-zinc-400 border-l border-zinc-800/50 rounded-l-xl bg-zinc-950/40 group-hover/row:text-white group-hover/row:bg-indigo-500/10 transition-all border-y border-zinc-900 shadow-sm relative">
                                   <div className="flex flex-col">
                                     <span className="truncate">{keywordValue}</span>
                                     <div className="flex gap-2 mt-1 opacity-40 group-hover/row:opacity-100 transition-opacity">
                                       <span className="text-[8px] font-mono">VOL: {(kw.volume || 0).toLocaleString()}</span>
                                       <span className="text-[8px] font-mono">DIF: {kw.difficulty || 0}</span>
                                     </div>
                                   </div>
                                 </td>
                                 <td className={`py-4 px-3 text-center border-x border-indigo-500/20 relative shadow-[inset_0_0_15px_rgba(79,70,229,0.05)] border-y border-indigo-500/5 ${getHeatmapColor(currentMainRank)}`}>
                                   <div className="flex flex-col items-center gap-1">
                                     <div className={`text-sm font-black inline-flex items-center justify-center w-full font-mono ${currentMainRank <= 3 ? 'text-emerald-400' : currentMainRank <= 10 ? 'text-emerald-500/80' : 'text-zinc-400'}`}>
                                       #{currentMainRank}
                                     </div>
                                     {isLeader && competitionData.length > 0 && (
                                       <div className="absolute top-1 right-1">
                                         <span className="text-[6px] text-white font-black uppercase tracking-tight bg-indigo-600 px-1 rounded-sm shadow-sm ring-1 ring-white/20">LEADER</span>
                                       </div>
                                     )}
                                   </div>
                                 </td>
                                 {savedDomains.map((savedDoc, sIdx) => {
                                   const savedRank = savedDoc.rankings[keywordValue] || 99;
                                   const diff = currentMainRank - savedRank;
                                   const rankColor = savedRank <= 3 ? 'text-emerald-400' : savedRank <= 10 ? 'text-emerald-500/70' : savedRank <= 30 ? 'text-zinc-400' : 'text-zinc-600';
                                   
                                   return (
                                     <td 
                                        key={`saved-cell-${sIdx}`} 
                                        className={(() => {
                                          const savedRanks = savedDomains.map(sd => sd.rankings[keywordValue] || 99).filter(r => r < 99);
                                          const bestSavedRank = savedRanks.length > 0 ? Math.min(...savedRanks) : 99;
                                          const isBestSavedForKeyword = savedRank < 99 && savedRank === bestSavedRank;
                                          return isBestSavedForKeyword
                                            ? `py-4 px-3 text-center border-2 border-amber-500 bg-amber-500/15 relative transition-all shadow-[0_0_15px_rgba(245,158,11,0.25)]`
                                            : `py-4 px-3 text-center border-x border-emerald-500/20 border-y border-emerald-500/5 transition-all ${getHeatmapColor(savedRank)}`;
                                        })()}
                                      >
                                         <div className="flex flex-col items-center gap-1 relative">
                                            {(() => {
                                              const savedRanks = savedDomains.map(sd => sd.rankings[keywordValue] || 99).filter(r => r < 99);
                                              const bestSavedRank = savedRanks.length > 0 ? Math.min(...savedRanks) : 99;
                                              const isBestSavedForKeyword = savedRank < 99 && savedRank === bestSavedRank;
                                              
                                              return (
                                                <>
                                                  <span className={`text-[13px] font-black font-mono ${isBestSavedForKeyword ? 'text-amber-400 font-extrabold' : rankColor}`}>
                                                    {savedRank > 98 ? '99+' : savedRank}
                                                  </span>
                                                  {isBestSavedForKeyword && (
                                                    <span className="text-[6px] text-zinc-950 bg-gradient-to-r from-amber-400 to-amber-500 font-extrabold px-1.5 py-0.5 rounded shadow-sm tracking-tighter shrink-0 select-none">
                                                      ★ BEST
                                                    </span>
                                                  )}
                                                  {diff !== 0 && savedRank !== 99 && currentMainRank !== 99 && !isBestSavedForKeyword && (
                                                    <div className={`flex items-center px-1.5 py-0.5 rounded-md text-[7px] font-black uppercase tracking-tighter ${diff > 0 ? 'bg-rose-500/10 border border-rose-500/20 text-rose-500' : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-500'}`}>
                                                      {diff > 0 ? `-${Math.abs(diff)} Gap` : `+${Math.abs(diff)} Adv`}
                                                    </div>
                                                  )}
                                                </>
                                              );
                                            })()}
                                         </div>
                                     </td>
                                   );
                                 })}
                                 {trackedCompetitors.map((compDomain, cIdx) => {
                                   const comp = competitionData.find(c => 
                                     c.domain.toLowerCase() === compDomain.toLowerCase() || 
                                     c.domain.toLowerCase().includes(compDomain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
                                     compDomain.toLowerCase().includes(c.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
                                   );
                                   const compRank = comp ? (comp.rankings[keywordValue] || comp.rankings[kw.keyword] || 99) : 99;
                                   const isLast = cIdx === trackedCompetitors.length - 1;
                                   const diff = currentMainRank - compRank;
                                   
                                   const rankColor = compRank <= 3 ? 'text-emerald-400' : compRank <= 10 ? 'text-emerald-500/70' : compRank <= 30 ? 'text-zinc-400' : 'text-zinc-600';

                                   return (
                                     <td key={cIdx} className={`py-4 px-3 text-center border-y border-zinc-900 group-hover/row:bg-zinc-900/60 transition-all ${getHeatmapColor(compRank)} ${isLast ? 'rounded-r-xl border-r border-zinc-800/50' : ''}`}>
                                        <div className="flex flex-col items-center gap-1">
                                          <span className={`text-[13px] font-black font-mono ${rankColor}`}>
                                            {comp ? (compRank > 98 ? '99+' : compRank) : '--'}
                                          </span>
                                          {comp && diff !== 0 && (
                                            <div className={`flex items-center px-1.5 py-0.5 rounded-md text-[7px] font-black uppercase tracking-tighter ${diff > 0 ? 'bg-rose-500/10 border border-rose-500/20 text-rose-500' : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-500'}`}>
                                              {diff > 0 ? `-${Math.abs(diff)} Gap` : `+${Math.abs(diff)} Adv`}
                                            </div>
                                          )}
                                        </div>
                                     </td>
                                   );
                                 })}
                               </tr>
                             );
                           })}
                           {competitionData.length > 0 && (
                             <tr className="bg-zinc-900/60 group/footer">
                               <td className="py-4 px-4 font-bold text-zinc-500 border-l border-zinc-800/50 rounded-l-xl uppercase tracking-widest text-[9px] group-hover/footer:text-zinc-300 transition-colors">
                                 Aggregated Visibility
                               </td>
                               <td className="py-4 px-3 text-center bg-indigo-900/20 border-x border-indigo-500/40 border-y border-indigo-500/20 font-mono">
                                  <div className="flex flex-col">
                                    <span className="text-xs font-black text-indigo-400">
                                      {Math.round(keywords.filter(kw => selectedMatrixKeywords.includes(kw.keyword || (kw as any).term)).reduce((acc, kw) => acc + (mainDomainMatrixRanks[kw.keyword || (kw as any).term] || kw.rank), 0) / selectedMatrixKeywords.length)}
                                    </span>
                                    <span className="text-[7px] text-zinc-500 uppercase font-black tracking-tight">Avg Rank</span>
                                  </div>
                               </td>
                               {savedDomains.map((savedDoc, sIdx) => {
                                  const selectedKws = keywords.filter(kw => selectedMatrixKeywords.includes(kw.keyword || (kw as any).term));
                                  const avgRank = Math.round(selectedKws.reduce((acc, kw) => {
                                    const r = savedDoc.rankings[kw.keyword || (kw as any).term] || 99;
                                    return acc + r;
                                  }, 0) / (selectedMatrixKeywords.length || 1));
                                  
                                  return (
                                    <td key={`saved-sum-${sIdx}`} 
                                        className={(() => {
                                          const allAverages = savedDomains.map(sd => {
                                            return Math.round(selectedKws.reduce((acc, kw) => acc + (sd.rankings[kw.keyword || (kw as any).term] || 99), 0) / (selectedKws.length || 1));
                                          });
                                          const minAverage = allAverages.length > 0 ? Math.min(...allAverages.filter(a => a < 99)) : 99;
                                          const isBestOverall = avgRank < 99 && avgRank === minAverage;
                                          return isBestOverall
                                            ? "py-4 px-3 text-center bg-amber-500/15 border-2 border-amber-400 font-mono shadow-[0_0_15px_rgba(245,158,11,0.25)] relative"
                                            : "py-4 px-3 text-center bg-emerald-900/10 border-x border-emerald-500/30 border-y border-emerald-500/20 font-mono";
                                        })()}
                                      >
                                        <div className="flex flex-col">
                                          {(() => {
                                            const allAverages = savedDomains.map(sd => {
                                              return Math.round(selectedKws.reduce((acc, kw) => acc + (sd.rankings[kw.keyword || (kw as any).term] || 99), 0) / (selectedKws.length || 1));
                                            });
                                            const minAverage = allAverages.length > 0 ? Math.min(...allAverages.filter(a => a < 99)) : 99;
                                            const isBestOverall = avgRank < 99 && avgRank === minAverage;
                                            return (
                                              <>
                                                <span className={`text-xs font-black ${isBestOverall ? 'text-amber-400 font-extrabold drop-shadow-[0_0_6px_rgba(245,158,11,0.3)] text-[13px]' : 'text-emerald-500/80'}`}>
                                                  {avgRank || '--'}
                                                </span>
                                                <span className={`text-[7px] uppercase font-black tracking-tight ${isBestOverall ? 'text-amber-400 font-black' : 'text-emerald-600/80'}`}>
                                                  {isBestOverall ? '🏆 Best Avg' : 'Avg Rank'}
                                                </span>
                                              </>
                                            );
                                          })()}
                                        </div>
                                    </td>
                                  );
                               })}
                               {trackedCompetitors.map((compDomain, cIdx) => {
                                 const comp = competitionData.find(c => 
                                   c.domain.toLowerCase() === compDomain.toLowerCase() || 
                                   c.domain.toLowerCase().includes(compDomain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase()) ||
                                   compDomain.toLowerCase().includes(c.domain.replace(/^https?:\/\//,'').replace(/^www\./,'').toLowerCase())
                                 );
                                 const selectedKws = keywords.filter(kw => selectedMatrixKeywords.includes(kw.keyword || (kw as any).term));
                                 const avgRank = comp ? Math.round(selectedKws.reduce((acc, kw) => {
                                   const r = comp.rankings[kw.keyword || (kw as any).term] || 99;
                                   return acc + r;
                                 }, 0) / selectedMatrixKeywords.length) : 0;
                                 const isLast = cIdx === trackedCompetitors.length - 1;
                                 
                                 return (
                                   <td key={cIdx} className={`py-4 px-3 text-center border-y border-zinc-800 font-mono ${isLast ? 'rounded-r-xl border-r border-zinc-800/50' : ''}`}>
                                      <div className="flex flex-col">
                                        <span className="text-xs font-black text-zinc-500">{avgRank || '--'}</span>
                                        <span className="text-[7px] text-zinc-600 uppercase font-black tracking-tight">Avg Rank</span>
                                      </div>
                                   </td>
                                 );
                               })}
                             </tr>
                           )}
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
