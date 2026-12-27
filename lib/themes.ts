// Discover's sections, by the theme id each pick carries (lib/discover.ts decides the theme).
export const THEME_NAMES: Record<string, string> = {
  "ai-news": "Latest in AI",
  "irish-news": "Irish news",
  "world-news": "World news",
  "hacker-news": "Hacker News",
  ai: "AI and technology",
  science: "Science and nature",
  society: "Politics and society",
  culture: "Books and culture",
  history: "History and lectures",
  design: "Design and making",
  life: "Life and mind",
  ideas: "Ideas and essays",
};

/** Sections that always come in this order, straight after the top picks. */
export const FIXED_ORDER = ["ai-news", "irish-news", "world-news", "hacker-news", "history"];
