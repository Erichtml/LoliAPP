export interface MdSegment {
    text: string;
    style: 'normal' | 'bold' | 'code' | 'link';
}

export interface MdLine {
    type: 'text' | 'heading1' | 'heading2' | 'heading3' | 'code_start' | 'code_end' | 'code_line' | 'list_item' | 'blockquote' | 'hr' | 'empty';
    segments: MdSegment[];
    raw: string;
    indent: number;
}

function parseInline(text: string): MdSegment[] {
    const segments: MdSegment[] = [];
    let i = 0;
    let buf = '';
    while (i < text.length) {
        if (text[i] === '`' && (i + 1 < text.length && text[i + 1] !== '`')) {
            if (buf) { segments.push({ text: buf, style: 'normal' }); buf = ''; }
            const end = text.indexOf('`', i + 1);
            if (end === -1) { buf += text.substring(i); i = text.length; }
            else { segments.push({ text: text.substring(i + 1, end), style: 'code' }); i = end + 1; }
        } else if (text[i] === '*' && i + 1 < text.length && text[i + 1] === '*') {
            if (buf) { segments.push({ text: buf, style: 'normal' }); buf = ''; }
            const end = text.indexOf('**', i + 2);
            if (end === -1) { buf += text.substring(i); i = text.length; }
            else { segments.push({ text: text.substring(i + 2, end), style: 'bold' }); i = end + 2; }
        } else if (text[i] === '[') {
            const closeBracket = text.indexOf(']', i + 1);
            if (closeBracket > i && closeBracket + 1 < text.length && text[closeBracket + 1] === '(') {
                const closeParen = text.indexOf(')', closeBracket + 2);
                if (closeParen > closeBracket) {
                    if (buf) { segments.push({ text: buf, style: 'normal' }); buf = ''; }
                    segments.push({ text: text.substring(i + 1, closeBracket), style: 'link' });
                    i = closeParen + 1;
                    continue;
                }
            }
            buf += text[i]; i++;
        } else {
            buf += text[i]; i++;
        }
    }
    if (buf) segments.push({ text: buf, style: 'normal' });
    return segments.length ? segments : [{ text, style: 'normal' }];
}

export function parseMarkdown(text: string): MdLine[] {
    if (!text) return [];
    const lines = text.split('\n');
    const result: MdLine[] = [];
    let inCodeBlock = false;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trimStart().startsWith('```')) {
            if (inCodeBlock) {
                result.push({ type: 'code_end', segments: [], raw: '', indent: 0 });
                inCodeBlock = false;
            } else {
                result.push({ type: 'code_start', segments: [], raw: line.trimStart().substring(3), indent: 0 });
                inCodeBlock = true;
            }
            continue;
        }
        if (inCodeBlock) {
            result.push({ type: 'code_line', segments: [{ text: line, style: 'code' }], raw: line, indent: 0 });
            continue;
        }
        if (line.trim() === '') {
            result.push({ type: 'empty', segments: [], raw: '', indent: 0 });
            continue;
        }
        if (line.trim() === '---' || line.trim() === '***' || line.trim() === '___') {
            result.push({ type: 'hr', segments: [], raw: '', indent: 0 });
            continue;
        }
        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
            const level = headingMatch[1].length;
            const type = level === 1 ? 'heading1' : level === 2 ? 'heading2' : 'heading3';
            result.push({ type, segments: parseInline(headingMatch[2]), raw: line, indent: 0 });
            continue;
        }
        const listMatch = line.match(/^(\s*)[-*+]\s+(.+)$/);
        if (listMatch) {
            const indent = Math.floor((listMatch[1] || '').length / 2);
            result.push({ type: 'list_item', segments: parseInline(listMatch[2]), raw: line, indent });
            continue;
        }
        const bqMatch = line.match(/^>\s?(.*)$/);
        if (bqMatch) {
            result.push({ type: 'blockquote', segments: parseInline(bqMatch[1] || ''), raw: line, indent: 0 });
            continue;
        }
        result.push({ type: 'text', segments: parseInline(line), raw: line, indent: 0 });
    }
    return result;
}
