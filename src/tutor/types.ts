/**
 * The tutor brain interface.
 *
 * A brain receives what the student said, the chat history and (optionally) a picture and a
 * text summary of the board. It replies with a stream of steps: things to say and board actions.
 * Any brain (scripted demo, an in-browser model, a local Ollama model, or a future cloud model)
 * can be plugged in by implementing `TutorBrain`.
 */

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

/** Where to put something. Coordinates are board units. If omitted, the room auto-places it. */
export type Place = Partial<Pt> & { below?: 'last' | string; rightOf?: 'last' | string };

export type BoardAction =
  | { type: 'write_latex'; latex: string; at?: Place; color?: string; size?: number; id?: string }
  | { type: 'write_text'; text: string; at?: Place; color?: string; size?: number; id?: string }
  | { type: 'draw_shape'; shape: 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle'; from: Pt; to: Pt; color?: string; dashed?: boolean; id?: string }
  | { type: 'draw_arrow_between'; from: string; to: string; color?: string; label?: string }
  | { type: 'highlight'; target: string | Rect; style?: 'circle' | 'box' | 'underline' | 'highlight'; color?: string }
  | { type: 'sticky_note'; text: string; at?: Place; color?: string; id?: string }
  | {
      type: 'plot';
      expressions: string[];
      at?: Place;
      xRange?: [number, number];
      yRange?: [number, number];
      /** Mark and label key points (roots, turning points, crossings), unless there are too many to read. */
      points?: boolean;
      id?: string;
    }
  | { type: 'insert_animation'; animation: string; params?: Record<string, number>; at?: Place; id?: string }
  | { type: 'point_at'; target: string | Pt }
  | { type: 'focus'; target: string | Rect | 'all' }
  | { type: 'clear_page' }
  | { type: 'new_page'; background?: 'plain' | 'squares' | 'dots' | 'graph' }
  | { type: 'goto_page'; index: number };

export type TutorStep =
  | { say: string; /** optional shorter text to show as caption (defaults to say) */ caption?: string }
  | { action: BoardAction }
  | { wait: number }
  | { suggest: string[] };

export interface ChatTurn {
  role: 'user' | 'tutor';
  text: string;
}

export interface BoardItemSummary {
  id: string;
  kind: string;
  author?: 'user' | 'tutor';
  /** LaTeX, text or equation(s) where known. */
  content?: string;
  rect: Rect;
  /** Selected on the board right now (e.g. the student pressed "Ask the tutor" about it). */
  selected?: boolean;
  /** For graphs: key points worked out exactly, e.g. "crosses the x axis at (1, 0); turning point (3, −4)". */
  facts?: string;
}

export interface BoardSummary {
  page: number;
  pageCount: number;
  items: BoardItemSummary[];
  view: Rect;
  /** The student's handwriting, read automatically line by line (may contain mistakes). */
  handwriting?: string[];
}

export interface TutorInput {
  /** What the student just said or typed. Empty for the opening turn. */
  text: string;
  history: ChatTurn[];
  board: BoardSummary;
  /** Lazily render the board as a PNG data URL (only if the brain can see images). */
  snapshot: () => Promise<string>;
  /** Abort if the student interrupts. */
  signal: AbortSignal;
}

export interface TutorBrain {
  id: string;
  name: string;
  /** Prepare the brain (download a model, check a server). Optional. */
  load?: (progress: (p: { text: string; progress?: number }) => void) => Promise<void>;
  /** The greeting step stream for a fresh lesson. */
  greet?: (input: TutorInput) => AsyncIterable<TutorStep>;
  respond: (input: TutorInput) => AsyncIterable<TutorStep>;
  /** Optional: summarise a lesson at the end. */
  summarise?: (history: ChatTurn[]) => Promise<string>;
  dispose?: () => Promise<void> | void;
}
