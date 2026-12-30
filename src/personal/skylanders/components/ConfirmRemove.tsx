import type { Skylander } from '../types';

import { Button } from './Button';
import { Dialog } from './Dialog';
import { Picture } from './Picture';

interface ConfirmRemoveProps
{
    /** The Skylander waiting to be removed, or null when the dialog is closed. */
    item: Skylander | null;
    onConfirm: (item: Skylander) => void;
    onCancel: () => void;
}

/**
 * Asks before removing a Skylander, from the collection or from Wanted, in place of window.confirm, which the browser draws in its
 * own style.
 */
export function ConfirmRemove({ item, onConfirm, onCancel }: ConfirmRemoveProps)
{
    return (
        <Dialog
            figure={item}
            labelledBy="sky-dialog-title"
            onBackdrop={onCancel}
            onClose={onCancel}
        >
            {item && (
                <>
                    <div className="sky-dialog__portrait">
                        <Picture src={item.image} />
                    </div>
                    <h2 id="sky-dialog-title" className="sky-dialog__title">
                        {item.wanted ? `Stop wanting ${item.name}?` : `Remove ${item.name}?`}
                    </h2>
                    <p className="sky-dialog__text">
                        {item.wanted
                            ? `${item.name} will leave the wanted list. You can always want it again later.`
                            : `${item.name} will leave the collection. You can always add it back later.`}
                    </p>
                    <div className="sky-dialog__actions">
                        <Button tone="blue" onClick={onCancel} autoFocus>
                            Keep
                        </Button>
                        <Button tone="red" onClick={() => onConfirm(item)}>
                            Remove
                        </Button>
                    </div>
                </>
            )}
        </Dialog>
    );
}
