import { useState, type Dispatch, type SetStateAction } from 'react';

import type { PictureBytes, PropPicture, Scenario, Store } from '../types';

import { blankScenario } from '../content/scenarios';
import { scenarioFromUvtt } from '../map/uvtt';
import { pictureSrc } from '../services/config';
import { confirmAction } from '../services/confirm';
import { baseName } from '../services/images';
import { fail, notify } from '../services/notify';

import type { Undoable } from './useHistory';

const pictureFailed = 'That picture did not upload. Is it a PNG, WebP or JPEG?';

interface UploadsProps
{
    store: Store;
    /** The prop pictures and map pictures the editor opens with, see MapEditor. */
    library: PropPicture[];
    backgrounds: PictureBytes[];
    history: Undoable<Scenario[]>;
    updateScenario: (id: string, update: (scenario: Scenario) => Scenario) => void;
    /** Hears a map made from a file, to add and open it. */
    onAdd: (scenario: Scenario) => void;
    /** Changes the picture the props tool places. */
    setPlacing: Dispatch<SetStateAction<PropPicture | null>>;
}

/** The files that come into the editor: prop pictures, map pictures and .dd2vtt maps. */
export function useUploads({ store, library: initialLibrary, backgrounds, history, updateScenario, onAdd, setPlacing }: UploadsProps)
{
    // An upload or import on its way, shown with a spinner until it lands.
    const [busy, setBusy] = useState<string | null>(null);
    // For the background button's tip, see ScenarioList, by picture address.
    const [pictureBytes, setPictureBytes] = useState(() => new Map(backgrounds.map(({ src, bytes }) => [src, bytes])));
    const [library, setLibrary] = useState(initialLibrary);

    // Shows label with a spinner while the work runs.
    function track<T>(label: string, work: Promise<T>): Promise<T>
    {
        setBusy(label);

        return work.finally(() => setBusy(null));
    }

    const upload = (files: File[]) =>
    {
        if (files.length === 0)
            return;

        const count = files.length === 1 ? 'the picture' : `${files.length} pictures`;

        track(`Uploading ${count}`, Promise.all(files.map(store.uploadProp)))
            .then((pictures) =>
            {
                // A picture already in the library comes back as that one, see uploadProp in
                // services/backend.ts, so it is placed but not listed twice.
                const known = new Set(library.map((picture) => picture.id));
                const added = pictures.filter((picture, at) => !known.has(picture.id) && pictures.findIndex((other) => other.id === picture.id) === at);
                const what = added.length === 1 ? 'the picture' : `${added.length} pictures`;

                setLibrary((current) => [...current, ...added]);
                setPlacing(pictures[0] ?? null);
                notify(added.length === 0 ? 'Already in your props. Click the map to place it.' : `Added ${what} to your props. Click the map to place it.`, 'done');
            })
            .catch(fail('One of those pictures did not upload. Is it a PNG, WebP or JPEG?'));
    };

    // Its placed copies go with it, on these maps here and on the others in convex/pictures.ts.
    // Only the maps that had one change, so the autosave sends just those.
    const removePicture = (picture: PropPicture) =>
        void confirmAction(`Delete ${picture.name} from your props? Every copy placed on your maps goes with it.`, 'Delete')
            .then((yes) =>
            {
                if (!yes)
                    return;

                return track(`Deleting ${picture.name}`, store.removeProp(picture)).then(() =>
                {
                    setLibrary((current) => current.filter((other) => other.id !== picture.id));
                    setPlacing((current) => (current?.id === picture.id ? null : current));
                    history.commit((current) =>
                        current.map((scenario) =>
                            scenario.props.some((prop) => prop.src === picture.src)
                                ? { ...scenario, props: scenario.props.filter((prop) => prop.src !== picture.src) }
                                : scenario,
                        ),
                    );
                    notify(`Deleted ${picture.name}.`, 'done');
                });
            })
            .catch(fail(`${picture.name} was not deleted. Check the connection and try again.`));

    const uploadMap = async (picture: Blob) =>
    {
        const stored = await store.uploadMap(picture);
        const { src, bytes } = stored;

        if (bytes !== undefined)
            setPictureBytes((sizes) => new Map(sizes).set(src, bytes));

        return stored;
    };

    // The file's picture is stored first, so the scenario only keeps its address.
    const load = (file: File) =>
    {
        const imported = file.text()
            .then((text) => scenarioFromUvtt(text, crypto.randomUUID(), baseName(file)))
            .then(async (scenario) =>
            {
                if (!scenario.background)
                    return scenario;

                const picture = await fetch(pictureSrc(scenario.background)).then((response) => response.blob());
                const { src } = await uploadMap(picture);

                return { ...scenario, background: src };
            });

        track(`Importing ${file.name}`, imported)
            .then((scenario) =>
            {
                onAdd(scenario);
                notify(`Imported ${scenario.name}, with ${scenario.walls.length} walls.`, 'done');
            })
            .catch(fail());
    };

    // A map from a plain picture, sized to it. The grid is lined up by hand with the G tool.
    const loadPicture = (file: File) =>
    {
        track('Uploading the map picture', uploadMap(file))
            .then(({ src, width, height }) =>
            {
                onAdd({
                    ...blankScenario(baseName(file)),
                    width,
                    height,
                    background: src,
                    spawn: { x: width / 2, y: height / 2 },
                });
                notify('New map made. Line the grid up with the Grid tool (G).', 'done');
            })
            .catch(() => notify(pictureFailed));
    };

    // A picture behind a map. The map takes the picture's size, and walls, props and the
    // spawn point keep their places; the spawn is pulled inside if the map got smaller.
    const setBackground = (id: string, file: File) =>
    {
        track('Uploading the background', uploadMap(file))
            .then(({ src, width, height }) =>
            {
                updateScenario(id, (scenario) => ({
                    ...scenario,
                    background: src,
                    width,
                    height,
                    spawn: { x: Math.min(scenario.spawn.x, width), y: Math.min(scenario.spawn.y, height) },
                }));
                notify('Background set.', 'done');
            })
            .catch(() => notify(pictureFailed));
    };

    return { busy, library, pictureBytes, upload, removePicture, load, loadPicture, setBackground };
}
