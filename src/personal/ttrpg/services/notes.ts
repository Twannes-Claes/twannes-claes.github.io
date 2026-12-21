/** A `#` heading of CHANGELOG.md or ROADMAP.md, with its text and its `##` parts. */
export interface NotesEntry
{
    title: string;
    text: string[];
    parts: { title: string; items: string[] }[];
}

/**
 * Reads the little Markdown the changelog and roadmap use: `#` entries, `##` parts, `-` items, an
 * indented line going on with the item above, and other lines as text, a blank line between two
 * pieces. Bold is left in, for splitBold.
 */
export function parseNotes(markdown: string): NotesEntry[]
{
    const entries: NotesEntry[] = [];
    const lines = markdown.split(/\r?\n/);

    for (const [index, line] of lines.entries())
    {
        const entry = entries.at(-1);
        const part = entry?.parts.at(-1);
        const words = line.trim();
        const afterText = index > 0 && !/^(#|- |\s|$)/.test(lines[index - 1]);

        if (line.startsWith('# '))
            entries.push({ title: words.slice(2), text: [], parts: [] });
        else if (!entry || !words)
            continue;
        else if (line.startsWith('## '))
            entry.parts.push({ title: words.slice(3), items: [] });
        else if (words.startsWith('- '))
            (part ?? entry.parts[entry.parts.push({ title: '', items: [] }) - 1]).items.push(words.slice(2));
        else if (/^\s/.test(line) && part?.items.length)
            part.items[part.items.length - 1] += ` ${words}`;
        else if (afterText)
            entry.text[entry.text.length - 1] += ` ${words}`;
        else
            entry.text.push(words);

    }

    return entries;
}

/** A line cut at its `**`, so every odd piece is bold. */
export function splitBold(line: string)
{
    return line.split('**');
}
