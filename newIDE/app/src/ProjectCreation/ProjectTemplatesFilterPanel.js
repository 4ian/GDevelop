// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import Tune from '../UI/CustomSvgIcons/Tune';
import Subheader from '../UI/Subheader';
import FlatButton from '../UI/FlatButton';
import ScrollView from '../UI/ScrollView';
import { Column, Line } from '../UI/Grid';
import { ResponsivePaperOrDrawer } from '../UI/ResponsivePaperOrDrawer';
import { useResponsiveWindowSize } from '../UI/Responsive/ResponsiveWindowMeasurer';
import { MultipleChoiceFilter } from '../AssetStore/AssetStoreFilterPanel';
import {
  type TemplateComplexity,
  type TemplateDimension,
  type TemplateType,
} from './ProjectTemplatesOrdering';

const styles = {
  // Keep the panel visible while the list scrolls.
  stickyContainer: {
    display: 'flex',
    alignSelf: 'flex-start',
    position: 'sticky',
    top: 0,
    // Keep the panel away from the scrollbar of the dialog.
    marginRight: 12,
  },
};

const templateTypeChoices = [
  { value: 'free', label: t`Free` },
  { value: 'premium', label: t`Premium` },
];
const complexityChoices = [
  { value: 'basic-controls', label: t`Basic controls` },
  { value: 'starter-template', label: t`Starter template` },
  { value: 'full-game', label: t`Full game` },
];

const dimensionChoices = [
  { value: '2d', label: t`2D` },
  { value: '3d', label: t`3D` },
];

const toggleValue = <T>(values: Set<T>, value: T, checked: boolean): Set<T> => {
  const newValues = new Set(values);
  if (checked) newValues.add(value);
  else newValues.delete(value);
  return newValues;
};

type Props = {|
  open: boolean,
  onClose: () => void,
  templateTypes: Set<TemplateType>,
  onChangeTemplateTypes: (Set<TemplateType>) => void,
  complexities: Set<TemplateComplexity>,
  onChangeComplexities: (Set<TemplateComplexity>) => void,
  dimensions: Set<TemplateDimension>,
  onChangeDimensions: (Set<TemplateDimension>) => void,
|};

const ProjectTemplatesFilterPanel = ({
  open,
  onClose,
  templateTypes,
  onChangeTemplateTypes,
  complexities,
  onChangeComplexities,
  dimensions,
  onChangeDimensions,
}: Props): React.Node => {
  const { isMobile } = useResponsiveWindowSize();
  return (
    <div style={isMobile || !open ? undefined : styles.stickyContainer}>
      <ResponsivePaperOrDrawer open={open} onClose={onClose}>
        <ScrollView>
          <Column>
            <Column noMargin>
              <Line alignItems="center">
                <Tune />
                <Subheader>
                  <Trans>Template filters</Trans>
                </Subheader>
              </Line>
            </Column>
            <Column noMargin>
              <MultipleChoiceFilter
                filterKey="TemplateType"
                title={<Trans>Template type</Trans>}
                choices={templateTypeChoices}
                isChoiceChecked={choice =>
                  templateTypes.has(
                    // $FlowFixMe[incompatible-type] - choices are template types.
                    choice
                  )
                }
                setChoiceChecked={(choice, checked) =>
                  onChangeTemplateTypes(
                    // $FlowFixMe[incompatible-type] - choices are template types.
                    toggleValue(templateTypes, choice, checked)
                  )
                }
              />
              <MultipleChoiceFilter
                filterKey="Complexity"
                title={<Trans>Complexity</Trans>}
                choices={complexityChoices}
                isChoiceChecked={choice =>
                  complexities.has(
                    // $FlowFixMe[incompatible-type] - choices are complexities.
                    choice
                  )
                }
                setChoiceChecked={(choice, checked) =>
                  onChangeComplexities(
                    // $FlowFixMe[incompatible-type] - choices are complexities.
                    toggleValue(complexities, choice, checked)
                  )
                }
              />
              <MultipleChoiceFilter
                filterKey="Dimension"
                title={<Trans>Graphics</Trans>}
                choices={dimensionChoices}
                isChoiceChecked={choice =>
                  dimensions.has(
                    // $FlowFixMe[incompatible-type] - choices are dimensions.
                    choice
                  )
                }
                setChoiceChecked={(choice, checked) =>
                  onChangeDimensions(
                    // $FlowFixMe[incompatible-type] - choices are dimensions.
                    toggleValue(dimensions, choice, checked)
                  )
                }
              />
              <Line justifyContent="center">
                <FlatButton
                  label={<Trans>Clear all filters</Trans>}
                  primary={false}
                  onClick={() => {
                    onChangeTemplateTypes(new Set());
                    onChangeComplexities(new Set());
                    onChangeDimensions(new Set());
                  }}
                />
              </Line>
            </Column>
          </Column>
        </ScrollView>
      </ResponsivePaperOrDrawer>
    </div>
  );
};

export default ProjectTemplatesFilterPanel;
