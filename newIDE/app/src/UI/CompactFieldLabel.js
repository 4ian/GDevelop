// @flow
import * as React from 'react';
import Tooltip from '@material-ui/core/Tooltip';
import Text from './Text';
import { MarkdownText } from './MarkdownText';
import { tooltipEnterDelay } from './Tooltip';
import PortalContainerContext from './PortalContainerContext';

const styles = {
  label: {
    overflow: 'hidden',
    // Limit to 2 lines, ending with an ellipsis when truncated.
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
  },
  labelWithDescription: {
    cursor: 'help',
  },
  // Same text size as the description, displayed with MarkdownText.
  tooltipLabel: { fontWeight: 'bold', fontSize: 14, lineHeight: '20px' },
};

/**
 * The content of the tooltip of a field: its name, followed by
 * its description if there is one.
 */
export const renderCompactFieldTooltip = (
  label: string,
  markdownDescription: ?string
): React.Node =>
  !markdownDescription ? (
    label
  ) : (
    <div>
      <div style={styles.tooltipLabel}>{label}</div>
      <MarkdownText source={markdownDescription} />
    </div>
  );

type Props = {|
  label: string,
  markdownDescription?: ?string,
  labelColor?: 'primary' | 'secondary',
  hideTooltip?: boolean,
|};

/**
 * The label of a compact field. Its tooltip shows the description if any.
 * Without description, the tooltip is only shown when the label is truncated.
 */
const CompactFieldLabel = ({
  label,
  markdownDescription,
  labelColor,
  hideTooltip,
}: Props): React.Node => {
  const portalContainer = React.useContext(PortalContainerContext);
  const textRef = React.useRef<any>(null);
  const [isTooltipOpen, setIsTooltipOpen] = React.useState(false);
  const hasDescription = !!markdownDescription;

  const openTooltip = React.useCallback(
    () => {
      const textElement = textRef.current;
      const isTruncated =
        !!textElement &&
        (textElement.scrollHeight > textElement.clientHeight ||
          textElement.scrollWidth > textElement.clientWidth);
      if (hasDescription || isTruncated) setIsTooltipOpen(true);
    },
    [hasDescription]
  );
  const closeTooltip = React.useCallback(() => setIsTooltipOpen(false), []);

  // Text does not allow to set these styles, so they are set on a container.
  const text = (
    <div
      ref={textRef}
      style={
        hasDescription
          ? { ...styles.label, ...styles.labelWithDescription }
          : styles.label
      }
    >
      <Text
        noMargin
        style={{ lineHeight: '17px', overflowWrap: 'anywhere' }}
        color={labelColor === 'primary' ? 'primary' : 'secondary'}
      >
        {label}
      </Text>
    </div>
  );
  if (hideTooltip) return text;

  return (
    <Tooltip
      title={renderCompactFieldTooltip(label, markdownDescription)}
      open={isTooltipOpen}
      onOpen={openTooltip}
      onClose={closeTooltip}
      enterDelay={tooltipEnterDelay}
      // A description is displayed above the label, so that the field and the next ones stay visible.
      placement={hasDescription ? 'top-start' : 'bottom'}
      PopperProps={{
        // Passing PopperProps replaces the theme default container (see FullThemeProvider).
        container: portalContainer,
        modifiers: hasDescription
          ? undefined
          : {
              offset: {
                enabled: true,
                /**
                 * It does not seem possible to get the tooltip closer to the anchor
                 * when positioned on top. So it is positioned on bottom with a negative offset.
                 */
                offset: '0,-20',
              },
            },
      }}
    >
      {text}
    </Tooltip>
  );
};

export default CompactFieldLabel;
