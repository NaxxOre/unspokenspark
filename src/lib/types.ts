// Client-facing types for the room API (safe to import anywhere).

export type SparkInfo = {
  matchedCards: number;
  gamesDone: number;
  messages: number;
  level: number;
  tier: "flicker" | "glow" | "blaze";
  revealAvailable: boolean;
};

export type ChatMessage = {
  id: string;
  senderId: string | null;
  mine: boolean;
  kind: string; // text | system | game | icebreakers | rescue | voice | reveal
  content: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

export type GameView = {
  id: string;
  type: string;
  status: string;
  state: Record<string, unknown>;
  scores: Record<string, unknown> | null;
};

export type RoomState = {
  room: {
    id: string;
    code: string;
    status: string;
    theme: string;
    demo: boolean;
    spark: SparkInfo;
    gamesDone: number;
    revealShown: boolean;
    inviteeHandle: string;
    inviteeName: string;
    inviteeJoined: boolean;
    lastActivityAt: string;
  };
  me: { id: string; role: "creator" | "invitee"; anonName: string; handle: string; displayName: string };
  peer: { id: string | null; anonName: string; role: string; present: boolean; handle: string; typing: boolean; typingUntil: string | null };
  presence: string[];
  cards: {
    id: string;
    index: number;
    kind: string;
    prompt: string;
    options: unknown;
    custom: boolean;
  }[];
  myAnswers: (string | null)[]; // aligned by card index
  theirAnswers: ({ value: string } | null)[]; // aligned by card index, null = not answered yet
  messages: ChatMessage[];
  games: GameView[];
  memories: { id: string; kind: string; icon: string | null; title: string; body: string; createdAt: string }[];
  icebreakers: string[];
  unlocks: { voiceNotes: boolean; reactionBursts: boolean; reveal: boolean };
};
