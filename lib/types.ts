export type BlockType = "p" | "h" | "quote" | "li" | "img" | "pre";

export type Block = {
  type: BlockType;
  text: string;
  level?: number;
  src?: string;
  alt?: string;
};

export type ArticleMeta = {
  id: string;
  url: string;
  title: string;
  site: string;
  domain: string;
  author?: string;
  published?: string;
  image?: string;
  favicon?: string;
  description?: string;
  wordCount: number;
  minutes: number;
  savedAt: string;
};

export type Article = ArticleMeta & { blocks: Block[] };

export type Provider = "chirp" | "gemini";

export type VoiceSettings = {
  provider: Provider;
  voice: string;
  speed: number;
  style: string;
};
