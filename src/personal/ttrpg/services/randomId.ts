/*
 * Phones open the dev server over plain http, where browsers leave crypto.randomUUID out, and every
 * new wall, mist, prop and note needs one. Imported by Shell.tsx, so it is there for the whole app.
 */
crypto.randomUUID ??= () =>
    '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
        (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16),
    ) as ReturnType<Crypto['randomUUID']>;
