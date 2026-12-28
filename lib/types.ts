export type BlockType = "p" | "h" | "quote" | "li" | "img" | "pre" | "table";

export type Link = { start: number; end: number; href: string };

export type Block = {
  type: BlockType;
  text: string;
  level?: number;
  src?: string;
  alt?: string;
  links?: Link[]; // character ranges of `text` that were links in the original
  verse?: boolean; // lines of a poem, kept as lines
  cont?: boolean; // the rest of a long paragraph split for the voice: no break shown before it
  comment?: { depth: number; by?: string; at?: string }; // part of a discussion thread; `by` on a comment's first paragraph
  n?: number; // a numbered list item's number
  depth?: number; // a list item inside another list
  caption?: boolean; // the caption under an image
  rows?: string[][]; // a table's cells, header row first (its text is empty: tables aren't read aloud)
};

/** One chapter of a recorded book: played from its own address, one after another. */
export type Chapter = { title: string; src: string; duration: number; reader?: string };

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
  video?: string; // a YouTube video id: the article plays it, with its description as the text
  audio?: string; // a podcast episode: the article plays it, with its show notes as the text
  duration?: number; // the episode's length in seconds
  chapters?: Chapter[]; // a recorded book (LibriVox): `audio` is its first chapter
  wordCount: number;
  minutes: number;
  savedAt: string;
  parser?: number; // which version of the book parser made the text (books only)
};

export type Article = ArticleMeta & { blocks: Block[] };

export type Provider = "chirp" | "gemini" | "elevenlabs";

export type VoiceSettings = {
  provider: Provider;
  voice: string;
  speed: number;
  style: string;
  autoplay: boolean; // carry on to the next article in the queue
  alternate?: boolean; // a different voice for each article, so it's clear a new one has started
};

export type Highlight = {
  id: string;
  block: number;
  start: number; // character offsets within the block's text
  end: number;
  text: string;
  note?: string;
  color?: string; // a key of HL_COLORS; yellow when missing
  createdAt: string;
};

export type ArticleState = {
  pos?: number; // block index to resume from
  progress?: number; // 0–1, share of spoken blocks reached (or of the episode heard)
  at?: number; // seconds into a podcast episode, so another device carries on from there
  chapter?: number; // the chapter of a recorded book that `at` is in
  archived?: boolean;
  finishedAt?: string;
  highlights?: Highlight[];
  updatedAt?: string;
};

export type Feed = { url: string; title: string; site?: string; addedAt: string };

export type FeedItem = {
  feed: string; // feed url
  feedTitle: string;
  title: string;
  url: string;
  published?: string;
  summary?: string;
  image?: string;
  video?: string; // a YouTube video id: these play in the app rather than being saved as text
  audio?: string; // a podcast episode's audio file
  duration?: number; // an episode's length in seconds
  description?: string; // a video's or episode's full description
};

export type UserState = {
  articles: Record<string, ArticleState>;
  feeds: Feed[];
};

export type DiscoverPick = {
  url: string;
  title: string;
  site: string;
  source: string; // the feed it came from
  summary?: string;
  image?: string;
  published?: string;
  yours: boolean; // from one of your feeds
  match: number; // 55–98: how close it is to what you read
  because?: string; // the title of the saved article it's most like
  wildcard?: boolean; // something different, mixed in on purpose
  theme?: string; // the section it goes in: a subject ("ai", "science", "history"…) or a fixed section ("irish-news"…)
  fixed?: boolean; // from a section that isn't picked by taste (the news), so it has no match
  video?: string; // a YouTube video id
  audio?: string; // a podcast episode's audio
  duration?: number; // a video's or episode's length in seconds
  description?: string; // its full description or show notes
};

/** A book from the Library: it lives on the Library's shelves, not in the queue. */
export const isBook = (a: { domain?: string }) => a.domain === "gutenberg.org" || a.domain === "librivox.org";
