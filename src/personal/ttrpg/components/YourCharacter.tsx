import { faPen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMutation } from 'convex/react';
import { useState } from 'react';

import type { GameSystem, Token } from '../types';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';

import { AuraPicker } from './AuraPicker';
import { PieceForm } from './CharacterList';
import { SettingGroup } from './SettingGroup';
import { SummonList } from './SummonList';
import { Swap } from './Swap';
import { TokenFace } from './TokenPicture';

interface YourCharacterProps
{
    sessionId: Id<'sessions'>;
    token: Token;
    system: GameSystem;
}

/**
 * A player's character in the Me tab: how it looks, changed in the same form as on the main menu,
 * its aura and its companions. A saved character changes with it, see setLook in convex/play.ts.
 */
export function YourCharacter({ sessionId, token, system }: YourCharacterProps)
{
    const saveLook = useMutation(api.play.setLook);
    const saveAura = useMutation(api.play.setAura);
    const [changing, setChanging] = useState(false);

    return (
        <SettingGroup title="Your character" folds="shut">
            <div className="ttrpg-your-character">
                <Swap
                    open={changing}
                    instead={(
                        <div className="ttrpg-summon__head">
                            <TokenFace {...token} />
                            <span className="ttrpg-row__text">
                                <span className="ttrpg-row__name">{token.name}</span>
                            </span>
                            <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label={`Change ${token.name}`} title="Change" onClick={() => setChanging(true)}>
                                <FontAwesomeIcon icon={faPen} />
                            </button>
                        </div>
                    )}
                >
                    <PieceForm
                        title={`Change ${token.name}`}
                        start={token}
                        character
                        numberless
                        onSave={({ name, color, size, cutOut }) => saveLook({ sessionId, name, color, size, cutOut }).then(() => ({ session: sessionId }))}
                        onDone={() => setChanging(false)}
                    />
                </Swap>
                <AuraPicker aura={token.aura} onChange={(feet) => saveAura({ joined: true, tokenId: token.id as Id<'tokens'>, feet })} />
                <SummonList sessionId={sessionId} system={system} color={token.color} />
            </div>
        </SettingGroup>
    );
}
