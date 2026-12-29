import type { Look } from '../content/variants';

/* Reads the top of a figure's page, which the wiki only hands over as wikitext. */

/** The tabs over the infobox picture, S1 being the first release. */
const lookTabs: Record<string, Look> = {
    S1: 'normal',
    S2: 'series2',
    S3: 'series3',
    LC: 'lightcore',
};

/**
 * File names of the infobox pictures by version. The infobox shows one per series, either as a
 * gallery of "Spyro.jpg|S1" lines or as tabs of "S1 = [[File:Spyro.jpg|290px]]".
 */
export function infoboxFiles(wikitext: string): Map<Look, string>
{
    const files = new Map<Look, string>();
    const field = /\|\s*image\s*=\s*(<(gallery|tabber)>[\s\S]*?<\/\2>)/i.exec(wikitext)?.[1] ?? '';
    const lines = [
        ...field.matchAll(/^\s*(?:(?:File|Image):)?([^|\n=[\]]+?)\s*\|\s*(\w+)\s*$/gim),
    ].map(([, file, tab]) => ({ file, tab }));
    const tabs = [...field.matchAll(/^\s*(\w+)\s*=\s*\[\[(?:File|Image):([^|\]]+)/gim)].map(
        ([, tab, file]) => ({ file, tab }),
    );

    for (const { file, tab } of [...lines, ...tabs])
    {
        const look = lookTabs[tab.toUpperCase()];

        if (look && !files.has(look))
            files.set(look, file.trim());

    }

    return files;
}

/**
 * The catchphrase in the quote at the top of a figure's page, and the recording of it that some
 * pages add inside the quote: {{Quote|All Fired Up!|Spyro's official catchphrase<br>[[File:Spyro
 * Catchphrase.mp3]]}}.
 */
export function catchphraseOf(wikitext: string): { line: string; file: string }
{
    const quote = /\{\{\s*quote\s*\|([^|}]*)\|([^\n]*?)\}\}/i.exec(wikitext);

    if (!quote)
        return { line: '', file: '' };

    // Drops wiki markup: ''italics'', '''bold''' and [[links|with labels]].
    const line = quote[1]
        .replace(/'{2,}/g, '')
        .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
        .trim();
    const file = /\[\[(?:File|Media):([^|\]]+\.(?:mp3|ogg|oga|wav))/i.exec(quote[2])?.[1] ?? '';

    return { line, file: file.trim() };
}
