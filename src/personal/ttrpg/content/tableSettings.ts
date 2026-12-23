import type { TableSettings } from '../types';

import { defaultAccent } from '../map/colours';
import { defaultBlood } from '../map/health';

/** The settings kept of a table with what was never changed filled in, on the server and in the demo alike. */
export function tableSettings({ fogLook, blood, secretSaves, gmColor, privateWhispers, system, upNext }: Partial<TableSettings> = {}): TableSettings
{
    return {
        fogLook: fogLook ?? null,
        blood: blood ?? defaultBlood,
        secretSaves: secretSaves === true,
        gmColor: gmColor ?? defaultAccent,
        privateWhispers: privateWhispers === true,
        system: system ?? '5e',
        upNext: upNext === true,
    };
}
