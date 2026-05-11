export interface DomainMetrics {
  da: number;
  pa: number;
  link_count: number;
}

export interface KeywordResult {
  keyword: string;
  rank: number;
  volume: number;
  difficulty: number;
}

export interface CompetitorInfo {
  domain: string;
  type: 'ecommerce' | 'b2b' | 'brand' | 'other';
}

export interface CompetitionData {
  domain: string;
  da: number;
  rankings: Record<string, number>; // keyword -> rank
}

export interface SerpResult {
  position: number;
  title: string;
  link: string;
  snippet: string;
}

export interface SerpResponse {
  organic_results: SerpResult[];
}
