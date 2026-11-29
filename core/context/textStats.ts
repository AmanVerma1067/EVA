/** Lines as an editor shows them; equals `wc -l` for newline-terminated text. The one line counter for every report. */
export const countLines = (text: string): number => (text === '' ? 0 : text.replace(/\n$/, '').split('\n').length);
