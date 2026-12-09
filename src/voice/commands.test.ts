import { describe, expect, it } from 'vitest';
import { voiceCommand } from './commands';

describe('spoken board commands', () => {
  it('understands short commands', () => {
    expect(voiceCommand('Undo')).toEqual({ do: 'undo' });
    expect(voiceCommand('okay new page please')).toEqual({ do: 'newPage' });
    expect(voiceCommand('next page.')).toEqual({ do: 'nextPage' });
    expect(voiceCommand('zoom in')).toEqual({ do: 'zoomIn' });
    expect(voiceCommand('rub that out')).toEqual({ do: 'removeLast' });
    expect(voiceCommand('use the eraser')).toEqual({ do: 'tool', tool: 'eraser' });
    expect(voiceCommand('rubber')).toEqual({ do: 'tool', tool: 'eraser' });
    expect(voiceCommand('red pen')).toEqual({ do: 'colour', colour: '#d6453d', label: 'red' });
    expect(voiceCommand('switch to blue')).toEqual({ do: 'colour', colour: '#2f6fd6', label: 'blue' });
    expect(voiceCommand('turn on instant maths')).toEqual({ do: 'instantOn' });
    expect(voiceCommand('convert my writing')).toEqual({ do: 'convertAll' });
    expect(voiceCommand('make it all into maths')).toEqual({ do: 'convertAll' });
    expect(voiceCommand('convert 5 metres to centimetres')).toBeNull();
    expect(voiceCommand('type up my working')).toEqual({ do: 'convertAll' });
    expect(voiceCommand('read it out')).toEqual({ do: 'readBack' });
    expect(voiceCommand('what did I write')).toEqual({ do: 'readBack' });
    expect(voiceCommand('instant maths off')).toEqual({ do: 'instantOff' });
  });

  it('leaves real questions for the tutor', () => {
    for (const s of ['can you undo the brackets in this expression', 'what is a new page in maths', 'why is the graph red', 'solve x squared equals four', 'how do I use the eraser on an iPad', 'hello']) {
      expect(voiceCommand(s), s).toBeNull();
    }
  });
});
