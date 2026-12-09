/**
 * Short spoken commands for the board, so you don't need the trackpad: "undo", "new page",
 * "red pen", "zoom in". Only a whole, short utterance counts, so "can you undo the brackets in
 * this?" still goes to the tutor.
 */

export type VoiceCommand =
  | { do: 'undo' | 'redo' | 'newPage' | 'nextPage' | 'prevPage' | 'zoomIn' | 'zoomOut' | 'fit' | 'removeLast' | 'readBack' | 'convertAll' | 'instantOn' | 'instantOff' | 'mathsEditor' | 'dictateOn' | 'dictateOff' }
  | { do: 'tool'; tool: 'pen' | 'highlighter' | 'eraser' | 'select' | 'hand' | 'text' | 'laser' }
  | { do: 'colour'; colour: string; label: string };

const COLOURS: Record<string, string> = {
  black: 'ink', blue: '#2f6fd6', red: '#d6453d', green: '#2f9a5a', orange: '#e07b28', purple: '#7c4dd6',
};

export function voiceCommand(said: string): VoiceCommand | null {
  const t = said
    .toLowerCase()
    .replace(/[.,!?]/g, ' ')
    .replace(/^\s*(?:ok(?:ay)?|right|please|can you|could you)\s+/, '')
    .replace(/\s+please\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.split(' ').length > 6) return null;
  if (/^(undo|undo that|go back|oops)$/.test(t)) return { do: 'undo' };
  if (/^(redo|redo that)$/.test(t)) return { do: 'redo' };
  if (/^(new page|(?:give me |add )?a new page|fresh page|blank page)$/.test(t)) return { do: 'newPage' };
  if (/^(next page|page down)$/.test(t)) return { do: 'nextPage' };
  if (/^(previous page|last page|page up|go back a page)$/.test(t)) return { do: 'prevPage' };
  if (/^(zoom in|bigger|make it bigger)$/.test(t)) return { do: 'zoomIn' };
  if (/^(zoom out|smaller|make it smaller)$/.test(t)) return { do: 'zoomOut' };
  if (/^(show (?:me )?everything|fit (?:to )?(?:the )?(?:screen|page)|zoom to fit)$/.test(t)) return { do: 'fit' };
  if (/^(rub (?:that|it) out|delete (?:that|it)|remove (?:that|it)|erase (?:that|it)|get rid of (?:that|it)|scrap that)$/.test(t)) return { do: 'removeLast' };
  if (/^(?:read (?:it|that|this)(?: out| back)?|read (?:it|that) out loud|say (?:it|that) back|what (?:did|have) (?:i|you) (?:write|written))$/.test(t)) return { do: 'readBack' };
  if (/^(?:convert|type up|tidy up|make) (?:all )?(?:my |the )?(?:writing|handwriting|working|page|everything|it all)(?: (?:into|to) (?:typed )?maths)?$/.test(t)) return { do: 'convertAll' };
  if (/^(?:turn on |switch on )?instant maths(?: on)?$/.test(t)) return { do: 'instantOn' };
  if (/^(?:turn off |switch off )instant maths$|^instant maths off$/.test(t)) return { do: 'instantOff' };
  if (/^(?:start (?:writing|dictating|dictation)|dictate|dictation on|write what i say)$/.test(t)) return { do: 'dictateOn' };
  if (/^(?:stop (?:writing|dictating|dictation)|dictation off|that'?s it|finished writing)$/.test(t)) return { do: 'dictateOff' };
  if (/^(?:open (?:the )?)?maths editor$|^type (?:some )?maths$/.test(t)) return { do: 'mathsEditor' };
  const tool = /^(?:(?:use|pick|get|give me) )?(?:the |a )?(pen|highlighter|eraser|rubber|select(?:ion)?(?: tool)?|hand(?: tool)?|move tool|text(?: tool)?|laser(?: pointer)?)$/.exec(t);
  if (tool) {
    const w = tool[1];
    const map = { pen: 'pen', highlighter: 'highlighter', eraser: 'eraser', rubber: 'eraser' } as const;
    if (w in map) return { do: 'tool', tool: map[w as keyof typeof map] };
    if (w.startsWith('select')) return { do: 'tool', tool: 'select' };
    if (w.startsWith('hand') || w === 'move tool') return { do: 'tool', tool: 'hand' };
    if (w.startsWith('text')) return { do: 'tool', tool: 'text' };
    return { do: 'tool', tool: 'laser' };
  }
  const col = /^(?:(?:use|pick|switch to|change to|give me) )?(?:the |a )?(black|blue|red|green|orange|purple)(?: pen| ink| colour| color)?$/.exec(t);
  if (col) return { do: 'colour', colour: COLOURS[col[1]], label: col[1] };
  return null;
}
