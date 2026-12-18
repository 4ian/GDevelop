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
import { ColumnStackLayout, LineStackLayout } from '../../UI/Layout';
import ObjectsRenderingService from '../../ObjectsRendering/ObjectsRenderingService';
import EventsIcon from '../../UI/CustomSvgIcons/Events';
import ExternalEventsIcon from '../../UI/CustomSvgIcons/ExternalEvents';
import ExtensionIcon from '../../UI/CustomSvgIcons/Extension';
import LayersIcon from '../../UI/CustomSvgIcons/Layers';
import SettingsIcon from '../../UI/CustomSvgIcons/Settings';
import type { NavigateToEventFromGlobalSearchParams } from '../../Utils/Search';
import type {
  OpenLayoutOptions,
  OpenCustomObjectEditorOptions,
} from '../../MainFrame/EditorContainers/BaseEditor';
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
  onOpenLayout?: (sceneName: string, options?: OpenLayoutOptions) => void,
  onOpenCustomObjectEditor?: (
    eventsFunctionsExtension: gdEventsFunctionsExtension,
    eventsBasedObject: gdEventsBasedObject,
    variantName: string,
    options?: OpenCustomObjectEditorOptions
  ) => void,
  onNavigateToEventFromGlobalSearch?: (
    params: NavigateToEventFromGlobalSearchParams
  ) => void,
  onOpenEventsFunctionsExtension?: (extensionName: string) => void,
|};

type Props = {|
  project: gdProject,
  resources: Array<gdResource>,
  areResourceUsagesExpanded?: boolean,
  onResourceUsagesExpandedChange?: (expanded: boolean) => void,
  ...ResourceUsagesNavigationProps,
|};

const UsagesSection = ({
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
  <Column expand noMargin>
    <LineStackLayout
      noMargin
      expand
      alignItems="center"
      justifyContent="space-between"
    >
      <Text size="body" noMargin style={textEllipsisStyle}>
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

const ObjectUsageIcon = ({
  project,
  object,
}: {|
  project: gdProject,
  object: gdObject,
|}): React.Node => {
  const thumbnail = ObjectsRenderingService.getThumbnail(
    project,
    object.getConfiguration()
  );
  return (
    <ListIcon
      iconSize={24}
      src={thumbnail.thumbnailSrc}
      thumbnail={thumbnail}
      project={project}
    />
  );
};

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

const getEventsUsagePrimaryText = (
  project: gdProject,
  usage: ResourceEventsUsage
): string => {
  const { name, behaviorName, objectName, functionName } = usage;
  if (usage.locationType !== 'extension') return name;
  if (!project.hasEventsFunctionsExtensionNamed(name)) return name;

  const extension = project.getEventsFunctionsExtension(name);
  const eventsBasedBehaviors = extension.getEventsBasedBehaviors();
  const eventsBasedObjects = extension.getEventsBasedObjects();
  const ownerFullName =
    behaviorName && eventsBasedBehaviors.has(behaviorName)
      ? eventsBasedBehaviors.get(behaviorName).getFullName() || behaviorName
      : objectName && eventsBasedObjects.has(objectName)
      ? eventsBasedObjects.get(objectName).getFullName() || objectName
      : null;
  return [extension.getFullName() || name, ownerFullName, functionName]
    .filter(Boolean)
    .join(' / ');
};

const renderEventsUsageIcon = (usage: ResourceEventsUsage): React.Node =>
  usage.locationType === 'layout' ? (
    <EventsIcon />
  ) : usage.locationType === 'external-events' ? (
    <ExternalEventsIcon />
  ) : (
    <ExtensionIcon />
  );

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
  if (usage.kind === 'custom-object-layer-effect') {
    return `custom-object-layer-effect:${usage.extensionName}:${
      usage.eventsBasedObjectName
    }:${usage.variantName}:${usage.layerName}:${usage.effectName}`;
  }
  if (usage.kind === 'extension-source-file') {
    return `extension-source-file:${usage.extensionName}`;
  }
  return usage.kind;
};

const renderOtherUsagePrimaryText = (usage: ResourceOtherUsage): React.Node => {
  if (
    usage.kind === 'layer-effect' ||
    usage.kind === 'custom-object-layer-effect'
  ) {
    return usage.effectName;
  }
  if (usage.kind === 'platform-specific-assets') {
    return <Trans>Project icons</Trans>;
  }
  if (usage.kind === 'loading-screen') return <Trans>Loading screen</Trans>;
  return usage.extensionFullName;
};

const renderOtherUsageIcon = (usage: ResourceOtherUsage): React.Node =>
  usage.kind === 'layer-effect' ||
  usage.kind === 'custom-object-layer-effect' ? (
    <LayersIcon />
  ) : usage.kind === 'extension-source-file' ? (
    <ExtensionIcon />
  ) : (
    <SettingsIcon />
  );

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
  if (usage.kind === 'custom-object-layer-effect') {
    const { layerName, variantName } = usage;
    const customObjectPath = `${usage.extensionFullName} / ${
      usage.eventsBasedObjectFullName
    }${variantName ? ` (${variantName})` : ''}`;
    if (!layerName) {
      return (
        <Trans>
          Effect of the base layer of the custom object {customObjectPath}
        </Trans>
      );
    }
    return (
      <Trans>
        Effect of the layer {layerName} of the custom object {customObjectPath}
      </Trans>
    );
  }
  if (usage.kind === 'extension-source-file') {
    return <Trans>Extension JavaScript file</Trans>;
  }
  return <Trans>Project properties</Trans>;
};

const ResourceUsages = ({
  project,
  resourceName,
  onOpenLayout,
  onOpenCustomObjectEditor,
  onNavigateToEventFromGlobalSearch,
  onOpenEventsFunctionsExtension,
}: {|
  project: gdProject,
  resourceName: string,
  ...ResourceUsagesNavigationProps,
|}): React.Node => {
  const { objectUsages, eventsUsages, otherUsages } = findResourceUsages(
    project,
    resourceName
  );
  const eventsCount = eventsUsages.reduce(
    (count, usage) => count + usage.eventPaths.length,
    0
  );

  const getOpenSceneHandler = (
    sceneName: string,
    selectedObjectName?: string
  ): ?() => void => {
    if (!onOpenLayout) return null;
    return () =>
      onOpenLayout(sceneName, {
        openEventsEditor: false,
        openSceneEditor: true,
        focusWhenOpened: 'scene',
        selectedObjectName,
      });
  };

  const getOpenCustomObjectHandler = (
    extensionName: string,
    eventsBasedObjectName: string,
    variantName: string,
    selectedObjectName?: string
  ): ?() => void => {
    if (!onOpenCustomObjectEditor) return null;
    return () => {
      if (!project.hasEventsFunctionsExtensionNamed(extensionName)) return;
      const extension = project.getEventsFunctionsExtension(extensionName);
      const eventsBasedObjects = extension.getEventsBasedObjects();
      if (!eventsBasedObjects.has(eventsBasedObjectName)) return;
      const eventsBasedObject = eventsBasedObjects.get(eventsBasedObjectName);
      onOpenCustomObjectEditor(extension, eventsBasedObject, variantName, {
        selectedObjectName,
      });
    };
  };

  const getOpenObjectUsageHandler = (
    usage: ResourceObjectUsage
  ): ?() => void => {
    if (usage.kind === 'global') {
      // Global objects are in the objects list of any scene.
      if (project.getLayoutsCount() === 0) return null;
      return getOpenSceneHandler(
        project.getLayoutAt(0).getName(),
        usage.objectName
      );
    }
    if (usage.kind === 'scene') {
      return getOpenSceneHandler(usage.sceneName, usage.objectName);
    }
    return getOpenCustomObjectHandler(
      usage.extensionName,
      usage.eventsBasedObjectName,
      usage.variantName,
      usage.objectName
    );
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
    if (usage.kind === 'layer-effect') {
      return getOpenSceneHandler(usage.sceneName);
    }
    if (usage.kind === 'custom-object-layer-effect') {
      return getOpenCustomObjectHandler(
        usage.extensionName,
        usage.eventsBasedObjectName,
        usage.variantName
      );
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
    <ColumnStackLayout noMargin expand>
      <UsagesSection
        title={<Trans>Objects using this resource</Trans>}
        count={objectUsages.length}
        emptyText={<Trans>Not used by any object.</Trans>}
      >
        {objectUsages.map(usage => (
          <UsageListItem
            key={getObjectUsageKey(usage)}
            primaryText={usage.objectName}
            secondaryText={renderObjectUsageSecondaryText(usage)}
            icon={<ObjectUsageIcon project={project} object={usage.object} />}
            onOpen={getOpenObjectUsageHandler(usage)}
          />
        ))}
      </UsagesSection>
      <UsagesSection
        title={<Trans>Events using this resource</Trans>}
        count={eventsCount}
        emptyText={<Trans>Not used in any event.</Trans>}
      >
        {eventsUsages.map(usage => {
          const primaryText = getEventsUsagePrimaryText(project, usage);
          return (
            <UsageListItem
              key={[
                usage.locationType,
                usage.name,
                usage.behaviorName,
                usage.objectName,
                usage.functionName,
              ].join(':')}
              primaryText={primaryText}
              secondaryText={renderEventsUsageSecondaryText(usage)}
              icon={renderEventsUsageIcon(usage)}
              onOpen={getOpenEventsUsageHandler(usage)}
            />
          );
        })}
      </UsagesSection>
      {otherUsages.length > 0 && (
        <UsagesSection
          title={<Trans>Other usages</Trans>}
          count={otherUsages.length}
          emptyText={null}
        >
          {otherUsages.map(usage => (
            <UsageListItem
              key={getOtherUsageKey(usage)}
              primaryText={renderOtherUsagePrimaryText(usage)}
              secondaryText={renderOtherUsageSecondaryText(usage)}
              icon={renderOtherUsageIcon(usage)}
              onOpen={getOpenOtherUsageHandler(usage)}
            />
          ))}
        </UsagesSection>
      )}
    </ColumnStackLayout>
  );
};

/**
 * Show where a resource is used. Usages are only searched while the section
 * is expanded, as it browses the whole project.
 */
export const ResourceUsagesList = ({
  resources,
  areResourceUsagesExpanded,
  onResourceUsagesExpandedChange,
  ...otherProps
}: Props): null | React.Node => {
  if (resources.length !== 1) return null;

  return (
    <Accordion
      expanded={areResourceUsagesExpanded}
      onChange={(event, expanded) => {
        if (onResourceUsagesExpandedChange) {
          onResourceUsagesExpandedChange(expanded);
        }
      }}
      noMargin
      costlyBody
    >
      <AccordionHeader>
        <Text size="sub-title" noMargin style={textEllipsisStyle}>
          <Trans>Usages of this resource</Trans>
        </Text>
      </AccordionHeader>
      <AccordionBody>
        <ResourceUsages resourceName={resources[0].getName()} {...otherProps} />
      </AccordionBody>
    </Accordion>
  );
};
