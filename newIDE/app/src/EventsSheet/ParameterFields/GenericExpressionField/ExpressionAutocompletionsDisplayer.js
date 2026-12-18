// @flow
import { I18n } from '@lingui/react';
import { type I18n as I18nType } from '@lingui/core';
import * as React from 'react';
import Popper from '@material-ui/core/Popper';
import muiZIndex from '@material-ui/core/styles/zIndex';
import ButtonBase from '@material-ui/core/ButtonBase';
import { type ExpressionAutocompletion } from '../../../ExpressionAutocompletion';
import Text from '../../../UI/Text';
import ScrollView, { type ScrollViewInterface } from '../../../UI/ScrollView';
import { getVisibleParameterTypes } from './FormatExpressionCall';
import { type ParameterRenderingServiceType } from '../ParameterFieldCommons';
import { type EnumeratedInstructionOrExpressionMetadata } from '../../../InstructionOrExpression/EnumeratedInstructionOrExpressionMetadata';
import { Column, Line } from '../../../UI/Grid';
import ObjectsRenderingService from '../../../ObjectsRendering/ObjectsRenderingService';
import { type Thumbnail } from '../../../ObjectsRendering/Thumbnail';
import ThumbnailImage from '../../../UI/ThumbnailImage';
import Paper from '../../../UI/Paper';
import PortalContainerContext from '../../../UI/PortalContainerContext';
import { mapFor } from '../../../Utils/MapFor';
import { Trans } from '@lingui/macro';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';
import { getVariableTypeToIcon } from '../../../VariablesList/VariableTypeSelector';
import { getVariableSourceIcon } from '../../ParameterFields/VariableField';
import PropertyIcon from '../../../UI/CustomSvgIcons/Settings';
import ParameterIcon from '../../../UI/CustomSvgIcons/Parameter';
import { LineStackLayout } from '../../../UI/Layout';
import { type AutocompletionAction } from './ExpressionAutocompletionsHandler';
import useForceUpdate from '../../../Utils/UseForceUpdate';
import { useOnResource3DPreviewRendered } from '../../../ResourcesList/ResourcePreview/Resource3DPreviewContext';

const gd: libGDevelop = global.gd;

const defaultTextStyle = {
  // Break words if they are too long to fit on a single line.
  overflow: 'hidden',
  overflowWrap: 'break-word',
};

const autocompletionIconSizeStyle = {
  maxWidth: 16,
  maxHeight: 16,
};

const getTypeToIcon = (type: string) => {
  // Reuse variable icons for property types.
  if (type === 'number') {
    return getVariableTypeToIcon()[gd.Variable.Number];
  } else if (type === 'boolean') {
    return getVariableTypeToIcon()[gd.Variable.Boolean];
  } else {
    return getVariableTypeToIcon()[gd.Variable.String];
  }
};

// $FlowFixMe[missing-local-annot]
const AutocompletionIcon = React.memo(({ src }) => {
  const {
    palette: { type: paletteType },
  } = React.useContext(GDevelopThemeContext);

  const shouldInvertGrayScale =
    paletteType === 'dark' &&
    (src.startsWith('data:image/svg+xml') || src.includes('_black'));
  return (
    <img
      src={src}
      alt=""
      style={{
        ...autocompletionIconSizeStyle,
        filter: shouldInvertGrayScale ? 'grayscale(1) invert(1)' : undefined,
      }}
    />
  );
});

const formatParameterTypesString = (
  parameterRenderingService: ParameterRenderingServiceType,
  i18n: I18nType,
  enumeratedExpressionMetadata: EnumeratedInstructionOrExpressionMetadata
) => {
  return getVisibleParameterTypes(enumeratedExpressionMetadata)
    .map(type => {
      const userFriendlyName = parameterRenderingService.getUserFriendlyTypeName(
        type
      );

      return userFriendlyName ? i18n._(userFriendlyName) : type;
    })
    .join(', ');
};

const AutocompletionRow = React.forwardRef(
  (
    {
      icon,
      iconSrc,
      thumbnail,
      project,
      secondaryIcon,
      label,
      parametersLabel,
      isSelected,
      onClick,
    }: {|
      icon: React.Node | null,
      iconSrc: string | null,
      thumbnail: ?Thumbnail,
      project: ?gdProject,
      secondaryIcon: React.Node | null,
      label: string,
      parametersLabel: string | null,
      isSelected: boolean,
      onClick: () => void,
    |},
    ref
  ) => {
    const trimmedLabel = label.length > 46 ? label.substr(0, 46) + '…' : label;

    // Determine which icon to render
    const renderIcon = () => {
      if (icon) return icon;
      if (thumbnail && thumbnail.spritesheetFrame && project) {
        return (
          <ThumbnailImage
            project={project}
            thumbnail={thumbnail}
            alt=""
            maxWidth={16}
            maxHeight={16}
            style={autocompletionIconSizeStyle}
          />
        );
      }
      if (iconSrc) return <AutocompletionIcon src={iconSrc} />;
      return null;
    };

    return (
      <ButtonBase
        style={styles.button}
        onPointerDown={e =>
          // Prevent default behavior that gives the focus to the button and makes
          // the field lose focus, hence closing the autocompletion displayer.
          e.preventDefault()
        }
        onClick={onClick}
        ref={ref}
      >
        <LineStackLayout noMargin expand>
          {renderIcon()}
          {secondaryIcon}
          <Text style={defaultTextStyle} noMargin align="left">
            {isSelected ? <b>{trimmedLabel}</b> : trimmedLabel}
            {parametersLabel && (
              <>
                (<i>{parametersLabel}</i>)
              </>
            )}
          </Text>
        </LineStackLayout>
      </ButtonBase>
    );
  }
);

const isParameterVisible = (
  expressionMetadata: gdExpressionMetadata,
  parameterIndex: number
): boolean => {
  const parameter = expressionMetadata.getParameter(parameterIndex);
  return (
    !parameter.isCodeOnly() &&
    // This filters parameters that are implicit because of the context
    // (MyObject.MyBehavior::).
    // Free functions have an instanceContainer as first parameter,
    // their first object parameter are kept.
    (parameterIndex !== 0 || parameter.getType() !== 'object') &&
    (parameterIndex !== 1 || parameter.getType() !== 'behavior')
  );
};

type ExpressionDocumentationProps = {|
  expressionMetadata: gdExpressionMetadata,
  i18n: I18nType,
  parameterRenderingService: ParameterRenderingServiceType,
|};

const ExpressionDocumentation = ({
  expressionMetadata,
  i18n,
  parameterRenderingService,
}: ExpressionDocumentationProps) => {
  return (
    <Column noMargin>
      {/* $FlowFixMe[incompatible-type] */}
      <Text style={defaultTextStyle} size="body2">
        {expressionMetadata.getDescription()}
      </Text>
      {mapFor(
        0,
        expressionMetadata.getParameters().getParametersCount(),
        parameterIndex => {
          const parameter = expressionMetadata
            .getParameters()
            .getParameterAt(parameterIndex);
          return (
            isParameterVisible(expressionMetadata, parameterIndex) && (
              // $FlowFixMe[incompatible-type]
              <Text style={defaultTextStyle} size="body2" key={parameterIndex}>
                <i>
                  {i18n._(
                    parameterRenderingService.getUserFriendlyTypeName(
                      parameter.getType()
                    )
                  )}
                </i>
                {' － ' + parameter.getDescription()}
              </Text>
            )
          );
        }
      )}
    </Column>
  );
};

type Props = {|
  project: ?gdProject,
  expressionAutocompletions: Array<ExpressionAutocompletion>,
  remainingCount: number,
  selectedCompletionIndex: number,
  additionalActions?: Array<AutocompletionAction>,
  anchorEl: Element,
  onChoose: (chosenExpressionAutocompletion: ExpressionAutocompletion) => void,
  onScroll: () => void,
  parameterRenderingService: ParameterRenderingServiceType,
|};

const styles = {
  container: {
    width: 370,
    maxHeight: 150,
    display: 'flex',
    overflowX: 'hidden',
  },
  button: {
    width: '100%',
    paddingLeft: 8,
    paddingRight: 8,
    justifyContent: 'flex-start',
  },
  tooManyTextContainer: {
    width: '100%',
  },
  popperStyle: {
    // Ensure the popper is above everything (modal, dialog, snackbar, tooltips, etc).
    // There will be only one ExpressionAutocompletionsDisplay opened at a time, so it's fair to put the
    // highest z index. If this is breaking, check the z-index of material-ui.
    zIndex: muiZIndex.tooltip + 100,
    flex: 1,
    display: 'flex',
    flexDirection: 'row',
  },
};

export default function ExpressionAutocompletionsDisplayer({
  project,
  expressionAutocompletions,
  remainingCount,
  selectedCompletionIndex,
  additionalActions,
  anchorEl,
  onChoose,
  onScroll,
  parameterRenderingService,
}: Props): null | React.Node {
  const scrollView = React.useRef((null: ?ScrollViewInterface));
  const selectedAutocompletionElement = React.useRef(
    (null: ?React.Component<any, any>)
  );
  const portalContainer = React.useContext(PortalContainerContext);
  useOnResource3DPreviewRendered(useForceUpdate());
  React.useEffect(
    () => {
      if (scrollView.current && selectedAutocompletionElement.current) {
        scrollView.current.scrollTo(selectedAutocompletionElement.current);
      }
    },
    [scrollView, selectedAutocompletionElement, selectedCompletionIndex]
  );

  if (
    expressionAutocompletions.length === 0 &&
    (!additionalActions || additionalActions.length === 0)
  )
    return null;

  return (
    <I18n>
      {({ i18n }) => (
        <Popper
          style={styles.popperStyle}
          open
          anchorEl={anchorEl}
          placement="bottom-start"
          container={portalContainer}
          disablePortal={
            // We can use a portal to display this component, because even if it
            // used inside a modal, which has a focus trap, it's entirely
            // controlled by the parent component.
            false
          }
        >
          <Paper
            variant="outlined"
            square
            style={styles.container}
            background="light"
          >
            <ScrollView ref={scrollView} onScroll={onScroll}>
              {expressionAutocompletions.map(
                (expressionAutocompletion, index) => {
                  const isSelected = selectedCompletionIndex === index;
                  const ref = isSelected
                    ? selectedAutocompletionElement
                    : undefined;

                  const parametersLabel = expressionAutocompletion.enumeratedExpressionMetadata
                    ? formatParameterTypesString(
                        parameterRenderingService,
                        i18n,
                        expressionAutocompletion.enumeratedExpressionMetadata
                      )
                    : null;

                  const label = expressionAutocompletion.completion;

                  // Get thumbnail for Object autocompletions
                  const thumbnail: ?Thumbnail =
                    expressionAutocompletion.kind === 'Object' &&
                    project &&
                    expressionAutocompletion.objectConfiguration
                      ? ObjectsRenderingService.getThumbnail(
                          project,
                          expressionAutocompletion.objectConfiguration
                        )
                      : null;

                  const iconSrc =
                    expressionAutocompletion.kind === 'Expression'
                      ? expressionAutocompletion.enumeratedExpressionMetadata
                          .iconFilename
                      : expressionAutocompletion.kind === 'Object'
                      ? thumbnail
                        ? thumbnail.thumbnailSrc
                        : 'res/types/object.png'
                      : expressionAutocompletion.kind === 'Behavior'
                      ? project && expressionAutocompletion.behaviorType
                        ? gd.MetadataProvider.getBehaviorMetadata(
                            project.getCurrentPlatform(),
                            expressionAutocompletion.behaviorType
                          ).getIconFilename()
                        : 'res/types/behavior.png'
                      : null;

                  const IconComponent =
                    expressionAutocompletion.kind === 'Variable'
                      ? expressionAutocompletion.variableScope ===
                        gd.VariablesContainer.Unknown
                        ? // No icon is displayed for child-variables
                          null
                        : getVariableSourceIcon(
                            expressionAutocompletion.variableScope
                          )
                      : expressionAutocompletion.kind === 'Property'
                      ? PropertyIcon
                      : expressionAutocompletion.kind === 'Parameter'
                      ? ParameterIcon
                      : null;
                  const icon = IconComponent ? (
                    <IconComponent style={autocompletionIconSizeStyle} />
                  ) : null;

                  const SecondaryIconComponent =
                    expressionAutocompletion.kind === 'Variable'
                      ? getVariableTypeToIcon()[
                          expressionAutocompletion.variableType
                        ]
                      : expressionAutocompletion.kind === 'Property'
                      ? getTypeToIcon(
                          gd.ValueTypeMetadata.getPrimitiveValueType(
                            gd.ValueTypeMetadata.convertPropertyTypeToValueType(
                              expressionAutocompletion.propertyType
                            )
                          )
                        )
                      : expressionAutocompletion.kind === 'Parameter'
                      ? getTypeToIcon(
                          gd.ValueTypeMetadata.getPrimitiveValueType(
                            expressionAutocompletion.parameterType
                          )
                        )
                      : null;
                  const secondaryIcon = SecondaryIconComponent ? (
                    <SecondaryIconComponent
                      style={autocompletionIconSizeStyle}
                    />
                  ) : null;

                  if (expressionAutocompletion.kind === 'Expression') {
                    if (expressionAutocompletion.isExact) return null;
                  }

                  return (
                    <AutocompletionRow
                      key={index}
                      icon={icon}
                      iconSrc={iconSrc}
                      thumbnail={thumbnail}
                      project={project}
                      secondaryIcon={secondaryIcon}
                      label={label}
                      parametersLabel={parametersLabel}
                      onClick={() => onChoose(expressionAutocompletion)}
                      isSelected={isSelected}
                      ref={ref}
                    />
                  );
                }
              )}
              {remainingCount > 0 && (
                <Column justifyContent="flex-start">
                  <Text>
                    <Trans>And others...</Trans>
                  </Text>
                </Column>
              )}
              {additionalActions &&
                additionalActions.map((action, index) => {
                  const isSelected =
                    selectedCompletionIndex ===
                    index + expressionAutocompletions.length;
                  const ref = isSelected
                    ? selectedAutocompletionElement
                    : undefined;

                  return (
                    <AutocompletionRow
                      key={index}
                      icon={action.renderIcon()}
                      iconSrc={null}
                      secondaryIcon={null}
                      label={i18n._(action.translatableValue)}
                      parametersLabel={null}
                      onClick={() => action.onClick()}
                      isSelected={isSelected}
                      ref={ref}
                    />
                  );
                })}
            </ScrollView>
          </Paper>
          {selectedCompletionIndex != null &&
            selectedCompletionIndex < expressionAutocompletions.length &&
            expressionAutocompletions[selectedCompletionIndex].kind ===
              'Expression' &&
            !expressionAutocompletions[selectedCompletionIndex].isExact && (
              <Paper
                variant="outlined"
                square
                style={styles.container}
                background="light"
              >
                <ScrollView autoHideScrollbar>
                  <Column>
                    <Line noMargin expand alignItems="center">
                      <ExpressionDocumentation
                        expressionMetadata={
                          expressionAutocompletions[selectedCompletionIndex]
                            .enumeratedExpressionMetadata.metadata
                        }
                        i18n={i18n}
                        parameterRenderingService={parameterRenderingService}
                      />
                    </Line>
                  </Column>
                </ScrollView>
              </Paper>
            )}
        </Popper>
      )}
    </I18n>
  );
}
