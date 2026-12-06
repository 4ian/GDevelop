// @flow
import { t } from '@lingui/macro';
import { I18n } from '@lingui/react';
import * as React from 'react';
import { CompactTextAreaField } from '../UI/CompactTextAreaField';

type Props = {|
  searchPhrases: gdVectorString,
  onChange: () => void,
|};

/**
 * The phrases describing when to use an extension, a custom behavior or a
 * custom object (one per line), used to find it when searching. The text is
 * kept as typed (an empty line while typing) and the non-empty lines are saved.
 */
const SearchPhrasesField = ({ searchPhrases, onChange }: Props): React.Node => {
  const [text, setText] = React.useState<string>(() =>
    searchPhrases.toJSArray().join('\n')
  );

  return (
    <I18n>
      {({ i18n }) => (
        <CompactTextAreaField
          label={i18n._(t`Search phrases (one per line)`)}
          placeholder={i18n._(
            t`When to use it, in the words of a game creator: "minimap in a corner of the screen", "radar on the HUD"...`
          )}
          value={text}
          onChange={newText => {
            setText(newText);
            searchPhrases.clear();
            newText
              .split('\n')
              .map(searchPhrase => searchPhrase.trim())
              .filter(Boolean)
              .forEach(searchPhrase => {
                searchPhrases.push_back(searchPhrase);
              });
            onChange();
          }}
          rows={3}
        />
      )}
    </I18n>
  );
};

export default SearchPhrasesField;
