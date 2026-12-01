// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { Accordion, AccordionHeader, AccordionBody } from '../../UI/Accordion';
import Chip from '../../UI/Chip';
import { Column, Line } from '../../UI/Grid';
import { List, ListItem } from '../../UI/List';
import ListIcon from '../../UI/ListIcon';
import Text from '../../UI/Text';
import { textEllipsisStyle } from '../../UI/TextEllipsis';
import { LineStackLayout } from '../../UI/Layout';
import ObjectsRenderingService from '../../ObjectsRendering/ObjectsRenderingService';
import type { NavigateToEventFromGlobalSearchParams } from '../../Utils/Search';
import {
  findResourceUsages,
  type ResourceEventsUsage,
  type ResourceObjectUsage,
  type ResourceOtherUsage,
} from './ResourceUsagesFinder';

const styles = {
  countChip: {
    height: 20,
    fontSize: 12,
    flexShrink: 0,
  },
};

export type ResourceUsagesNavigationProps = {|
  onOpenLayout?: (
    sceneName: string,
    options?: {|
      openEventsEditor: boolean,
      openSceneEditor: boolean,
      focusWhenOpened:
        | 'scene-or-events-otherwise'
        | 'scene'
        | 'events'
        | 'none',
      +selectedObjectName?: ?string,
    |}
  ) => void,
  onOpenCustomObjectEditor?: (
    eventsFunctionsExtension: gdEventsFunctionsExtension,
    eventsBasedObject: gdEventsBasedObject,
    variantName: string,
    options?: {| +selectedObjectName?: ?string |}
  ) => void,
  onNavigateToEventFromGlobalSearch?: (
    params: NavigateToEventFromGlobalSearchParams
  ) => void,
  onOpenEventsFunctionsExtension?: (extensionName: string) => void,
|};

type Props = {|
  project: gdProject,
  resources: Array<gdResource>,
  ...ResourceUsagesNavigationProps,
|};

const UsagesAccordion = ({
  title,
  count,
  emptyText,
  children,
}: {|
  title: React.Node,
  count: number,
  emptyText: React.Node,
  children: React.Node,
|}) => (
  <Accordion defaultExpanded={false} noMargin costlyBody>
    <AccordionHeader>
      <LineStackLayout
        noMargin
        expand
        alignItems="center"
        justifyContent="space-between"
      >
        <Text size="sub-title" noMargin style={textEllipsisStyle}>
          {title}
        </Text>
        <Chip
          size="small"
          variant="outlined"
          color="secondary"
          label={count.toString()}
          style={styles.countChip}
          disableAutoTranslate
        />
      </LineStackLayout>
    </AccordionHeader>
    <AccordionBody disableGutters>
      <Column expand>
        {count === 0 ? (
          <Line>
            <Text size="body-small" color="secondary" noMargin>
              {emptyText}
            </Text>
          </Line>
        ) : (
          <List style={{ padding: 0 }}>{children}</List>
        )}
      </Column>
    </AccordionBody>
  </Accordion>
);

const UsageListItem = ({
  primaryText,
  secondaryText,
  icon,
  onOpen,
}: {|
  primaryText: React.Node,
  secondaryText: React.Node,
  icon?: React.Node,
  onOpen: ?() => void,
|}) =>
  onOpen ? (
    <ListItem
      primaryText={primaryText}
      secondaryText={secondaryText}
      secondaryTextSize="body-small"
      disableAutoTranslate
      leftIcon={icon}
      noPadding
      onClick={onOpen}
      displayLinkButton
      onOpenLink={onOpen}
    />
  ) : (
    <ListItem
      primaryText={primaryText}
      secondaryText={secondaryText}
      secondaryTextSize="body-small"
      disableAutoTranslate
      leftIcon={icon}
      noPadding
    />
  );

const getObjectUsageKey = (usage: ResourceObjectUsage): string => {
  if (usage.kind === 'global') {
    return `global:${usage.objectName}`;
  }
  if (usage.kind === 'scene') {
    return `scene:${usage.sceneName}:${usage.objectName}`;
  }
  return `custom-object:${usage.extensionName}:${usage.eventsBasedObjectName}:${
    usage.variantName
  }:${usage.objectName}`;
};

const renderObjectUsageSecondaryText = (
  usage: ResourceObjectUsage
): React.Node => {
  if (usage.kind === 'global') {
    return <Trans>Global object</Trans>;
  }
  if (usage.kind === 'scene') {
    const { sceneName } = usage;
    return <Trans>Scene: {sceneName}</Trans>;
  }
  const { extensionFullName, eventsBasedObjectFullName, variantName } = usage;
  const customObjectPath = `${extensionFullName} / ${eventsBasedObjectFullName}`;
  if (variantName) {
    return (
      <Trans>
        Custom object: {customObjectPath} ({variantName})
      </Trans>
    );
  }
  return <Trans>Custom object: {customObjectPath}</Trans>;
};

const getEventsUsagePrimaryText = (usage: ResourceEventsUsage): string =>
  usage.locationType === 'extension'
    ? [usage.name, usage.behaviorName || usage.objectName, usage.functionName]
        .filter(Boolean)
        .join(' / ')
    : usage.name;

const renderEventsUsageSecondaryText = (
  usage: ResourceEventsUsage
): React.Node => {
  const eventsCount = usage.eventPaths.length;
  if (usage.locationType === 'layout') {
    return <Trans>Scene events ({eventsCount})</Trans>;
  }
  if (usage.locationType === 'external-events') {
    return <Trans>External events ({eventsCount})</Trans>;
  }
  return <Trans>Extension function ({eventsCount})</Trans>;
};

const getOtherUsageKey = (usage: ResourceOtherUsage): string => {
  if (usage.kind === 'layer-effect') {
    return `layer-effect:${usage.sceneName}:${usage.layerName}:${
      usage.effectName
    }`;
  }
  if (usage.kind === 'extension-source-file') {
    return `extension-source-file:${usage.extensionName}`;
  }
  return usage.kind;
};

const renderOtherUsagePrimaryText = (usage: ResourceOtherUsage): React.Node => {
  if (usage.kind === 'layer-effect') return usage.effectName;
  if (usage.kind === 'platform-specific-assets') {
    return <Trans>Project icons</Trans>;
  }
  if (usage.kind === 'loading-screen') return <Trans>Loading screen</Trans>;
  return usage.extensionName;
};

const renderOtherUsageSecondaryText = (
  usage: ResourceOtherUsage
): React.Node => {
  if (usage.kind === 'layer-effect') {
    const { sceneName, layerName } = usage;
    if (!layerName) {
      return <Trans>Effect of the base layer of the scene {sceneName}</Trans>;
    }
    return (
      <Trans>
        Effect of the layer {layerName} of the scene {sceneName}
      </Trans>
    );
  }
  if (usage.kind === 'extension-source-file') {
    return <Trans>Extension JavaScript file</Trans>;
  }
  return <Trans>Project properties</Trans>;
};

export const ResourceUsagesList = ({
  project,
  resources,
  onOpenLayout,
  onOpenCustomObjectEditor,
  onNavigateToEventFromGlobalSearch,
  onOpenEventsFunctionsExtension,
}: Props): null | React.Node => {
  if (resources.length !== 1) return null;

  const resourceName = resources[0].getName();
  const { objectUsages, eventsUsages, otherUsages } = findResourceUsages(
    project,
    resourceName
  );
  const eventsCount = eventsUsages.reduce(
    (count, usage) => count + usage.eventPaths.length,
    0
  );

  const getOpenObjectUsageHandler = (
    usage: ResourceObjectUsage
  ): ?() => void => {
    if (usage.kind === 'scene' && onOpenLayout) {
      const { sceneName, objectName } = usage;
      return () => {
        onOpenLayout(sceneName, {
          openEventsEditor: false,
          openSceneEditor: true,
          focusWhenOpened: 'scene',
          selectedObjectName: objectName,
        });
      };
    }
    if (usage.kind === 'custom-object' && onOpenCustomObjectEditor) {
      const {
        extensionName,
        eventsBasedObjectName,
        variantName,
        objectName,
      } = usage;
      return () => {
        if (!project.hasEventsFunctionsExtensionNamed(extensionName)) return;
        const extension = project.getEventsFunctionsExtension(extensionName);
        const eventsBasedObjects = extension.getEventsBasedObjects();
        if (!eventsBasedObjects.has(eventsBasedObjectName)) return;
        const eventsBasedObject = eventsBasedObjects.get(eventsBasedObjectName);
        onOpenCustomObjectEditor(extension, eventsBasedObject, variantName, {
          selectedObjectName: objectName,
        });
      };
    }
    return null;
  };

  const getOpenEventsUsageHandler = (
    usage: ResourceEventsUsage
  ): ?() => void => {
    if (!onNavigateToEventFromGlobalSearch) return null;
    const { eventPaths, ...location } = usage;
    return () =>
      onNavigateToEventFromGlobalSearch({
        ...location,
        eventPath: eventPaths[0],
        highlightedEventPaths: eventPaths,
        searchText: resourceName,
        searchFilterParams: {
          matchCase: true,
          searchInConditions: true,
          searchInActions: true,
          searchInEventStrings: false,
          searchInInstructionNames: false,
        },
      });
  };

  const getOpenOtherUsageHandler = (usage: ResourceOtherUsage): ?() => void => {
    if (usage.kind === 'layer-effect' && onOpenLayout) {
      const { sceneName } = usage;
      return () =>
        onOpenLayout(sceneName, {
          openEventsEditor: false,
          openSceneEditor: true,
          focusWhenOpened: 'scene',
        });
    }
    if (
      usage.kind === 'extension-source-file' &&
      onOpenEventsFunctionsExtension
    ) {
      const { extensionName } = usage;
      return () => onOpenEventsFunctionsExtension(extensionName);
    }
    return null;
  };

  return (
    <>
      <UsagesAccordion
        title={<Trans>Objects using this resource</Trans>}
        count={objectUsages.length}
        emptyText={<Trans>Not used by any object.</Trans>}
      >
        {objectUsages.map(usage => (
          <UsageListItem
            key={getObjectUsageKey(usage)}
            primaryText={usage.objectName}
            secondaryText={renderObjectUsageSecondaryText(usage)}
            icon={
              <ListIcon
                iconSize={24}
                src={ObjectsRenderingService.getThumbnail(
                  project,
                  usage.object.getConfiguration()
                )}
              />
            }
            onOpen={getOpenObjectUsageHandler(usage)}
          />
        ))}
      </UsagesAccordion>
      <UsagesAccordion
        title={<Trans>Events using this resource</Trans>}
        count={eventsCount}
        emptyText={<Trans>Not used in any event.</Trans>}
      >
        {eventsUsages.map(usage => {
          const primaryText = getEventsUsagePrimaryText(usage);
          return (
            <UsageListItem
              key={`${usage.locationType}:${primaryText}`}
              primaryText={primaryText}
              secondaryText={renderEventsUsageSecondaryText(usage)}
              onOpen={getOpenEventsUsageHandler(usage)}
            />
          );
        })}
      </UsagesAccordion>
      {otherUsages.length > 0 && (
        <UsagesAccordion
          title={<Trans>Other usages</Trans>}
          count={otherUsages.length}
          emptyText={null}
        >
          {otherUsages.map(usage => (
            <UsageListItem
              key={getOtherUsageKey(usage)}
              primaryText={renderOtherUsagePrimaryText(usage)}
              secondaryText={renderOtherUsageSecondaryText(usage)}
              onOpen={getOpenOtherUsageHandler(usage)}
            />
          ))}
        </UsagesAccordion>
      )}
    </>
  );
};
