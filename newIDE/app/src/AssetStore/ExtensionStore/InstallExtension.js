// @flow
import { type I18n as I18nType } from '@lingui/core';
import * as React from 'react';
import { showErrorBox } from '../../UI/Messages/MessageBox';
import {
  getExtension,
  getExtensionsRegistry,
  type ExtensionShortHeader,
  type BehaviorShortHeader,
  type SerializedExtension,
  type ExtensionDependency,
} from '../../Utils/GDevelopServices/Extension';
import { type EventsFunctionsExtensionsState } from '../../EventsFunctionsExtensionsLoader/EventsFunctionsExtensionsContext';
import { t } from '@lingui/macro';
import { mapVector } from '../../Utils/MapFor';
import { type ObjectAsset } from '../../Utils/GDevelopServices/Asset';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import EventsFunctionsExtensionsContext from '../../EventsFunctionsExtensionsLoader/EventsFunctionsExtensionsContext';
import uniqBy from 'lodash/uniqBy';
import flatten from 'lodash/flatten';
import { ExtensionStoreContext } from './ExtensionStoreContext';

import { getIDEVersion } from '../../Version';
import uniq from 'lodash/uniq';
import {
  getBreakingChanges,
  isCompatibleWithGDevelopVersion,
  formatExtensionsBreakingChanges,
  type ExtensionChange,
} from '../../Utils/Extension/ExtensionCompatibilityChecker.js';
import InAppTutorialContext from '../../InAppTutorial/InAppTutorialContext';
import PromisePool from '@supercharge/promise-pool';
import { retryIfFailed } from '../../Utils/RetryIfFailed';
import { IMPORTED_FILE_ORIGIN_NAME } from '../../Utils/Extension/ExtensionOrigin';
import { getSerializedExtensionWithJsonEvents } from '../../Utils/EventScriptStorage';
import { complyVariantsToEventsBasedObjectOf } from '../InstallAsset';
import ExtensionChangesToKeepContext, {
  type ChooseExtensionChangesToKeep,
} from './ExtensionChangesToKeep/ExtensionChangesToKeepContext';

const gd: libGDevelop = global.gd;

export type RequiredExtensionInstallation = {|
  requiredExtensionShortHeaders: Array<ExtensionShortHeader>,
  missingExtensionShortHeaders: Array<ExtensionShortHeader>,
  outOfDateExtensionShortHeaders: Array<ExtensionShortHeader>,
  breakingChangesExtensionShortHeaders: Array<ExtensionShortHeader>,
  incompatibleWithIdeExtensionShortHeaders: Array<ExtensionShortHeader>,
  safeToUpdateExtensions: Array<ExtensionShortHeader>,
  unknownExtensionDependencies: Array<ExtensionDependency>,
  isGDevelopUpdateNeeded: boolean,
|};

// Returns the given registry if already loaded, otherwise fetches it directly
// (with retry) so callers can tell a network issue apart from a missing extension.
export const ensureExtensionsRegistryLoaded = async (extensionShortHeadersByName: {
  [name: string]: ExtensionShortHeader,
}): Promise<{ [name: string]: ExtensionShortHeader }> => {
  if (Object.keys(extensionShortHeadersByName).length > 0) {
    return extensionShortHeadersByName;
  }

  let extensionsRegistry;
  try {
    extensionsRegistry = await retryIfFailed({ times: 3 }, () =>
      getExtensionsRegistry()
    );
  } catch (error) {
    throw new Error(
      `The extension registry could not be loaded (${
        error.message
      }). This is likely a temporary network issue - try again.`
    );
  }

  const freshHeadersByName: { [name: string]: ExtensionShortHeader } = {};
  extensionsRegistry.headers.forEach(header => {
    freshHeadersByName[header.name] = header;
  });
  return freshHeadersByName;
};

export const getExtensionHeader = (
  extensionShortHeadersByName: {
    [name: string]: ExtensionShortHeader,
  },
  extensionName: string
): ExtensionShortHeader | null => {
  const extensionShortHeader = extensionShortHeadersByName[extensionName];
  return extensionShortHeader;
};

type CheckRequiredExtensionsArgs = {|
  requiredExtensions: Array<ExtensionDependency>,
  project: gdProject,
  extensionShortHeadersByName: {
    [name: string]: ExtensionShortHeader,
  },
  shouldAllowUnknownExtension?: boolean,
|};

export const checkRequiredExtensionsUpdate = async ({
  requiredExtensions,
  project,
  extensionShortHeadersByName,
  shouldAllowUnknownExtension,
}: CheckRequiredExtensionsArgs): Promise<RequiredExtensionInstallation> => {
  if (requiredExtensions.length === 0) {
    return {
      requiredExtensionShortHeaders: [],
      missingExtensionShortHeaders: [],
      outOfDateExtensionShortHeaders: [],
      breakingChangesExtensionShortHeaders: [],
      incompatibleWithIdeExtensionShortHeaders: [],
      safeToUpdateExtensions: [],
      unknownExtensionDependencies: [],
      isGDevelopUpdateNeeded: false,
    };
  }

  const requiredExtensionShortHeaders: Array<ExtensionShortHeader> = [];
  const unknownExtensionDependencies: Array<ExtensionDependency> = [];
  for (const requiredExtension of requiredExtensions) {
    const extensionShortHeader = getExtensionHeader(
      extensionShortHeadersByName,
      requiredExtension.extensionName
    );
    if (extensionShortHeader) {
      requiredExtensionShortHeaders.push(extensionShortHeader);
    } else if (
      !project.hasEventsFunctionsExtensionNamed(requiredExtension.extensionName)
    ) {
      unknownExtensionDependencies.push(requiredExtension);
    }
  }

  // Add extensions dependencies
  for (let i = 0; i < requiredExtensionShortHeaders.length; i++) {
    const requiredExtensionShortHeader = requiredExtensionShortHeaders[i];
    let { requiredExtensions } = requiredExtensionShortHeader;
    if (!requiredExtensions) {
      continue;
    }
    requiredExtensions = requiredExtensions.filter(
      ({ extensionName }) =>
        !requiredExtensionShortHeaders.some(
          extensionShortHeader => extensionShortHeader.name === extensionName
        )
    );
    for (const requiredExtension of requiredExtensions) {
      const extensionShortHeader = getExtensionHeader(
        extensionShortHeadersByName,
        requiredExtension.extensionName
      );
      if (extensionShortHeader) {
        requiredExtensionShortHeaders.push(extensionShortHeader);
      } else if (
        !project.hasEventsFunctionsExtensionNamed(
          requiredExtension.extensionName
        )
      ) {
        unknownExtensionDependencies.push(requiredExtension);
      }
    }
  }

  if (!shouldAllowUnknownExtension && unknownExtensionDependencies.length > 0) {
    throw new Error(
      'Unable to find extension ' +
        unknownExtensionDependencies
          .map(dependency => dependency.extensionName)
          .join(', ') +
        ' in the registry.'
    );
  }

  const incompatibleWithIdeExtensionShortHeaders = requiredExtensionShortHeaders.filter(
    requiredExtensionShortHeader =>
      !isCompatibleWithGDevelopVersion(
        getIDEVersion(),
        requiredExtensionShortHeader.gdevelopVersion
      )
  );

  const outOfDateExtensionShortHeaders = requiredExtensionShortHeaders.filter(
    requiredExtensionShortHeader =>
      project.hasEventsFunctionsExtensionNamed(
        requiredExtensionShortHeader.name
      ) &&
      project
        .getEventsFunctionsExtension(requiredExtensionShortHeader.name)
        .getVersion() !== requiredExtensionShortHeader.version
  );

  const breakingChangesExtensionShortHeaders = outOfDateExtensionShortHeaders.filter(
    requiredExtensionShortHeader =>
      project.hasEventsFunctionsExtensionNamed(
        requiredExtensionShortHeader.name
      ) &&
      getBreakingChanges(
        project
          .getEventsFunctionsExtension(requiredExtensionShortHeader.name)
          .getVersion(),
        requiredExtensionShortHeader
      ).length > 0
  );

  const missingExtensionShortHeaders = filterMissingExtensions(
    gd,
    requiredExtensionShortHeaders
  );

  const safeToUpdateExtensions = outOfDateExtensionShortHeaders.filter(
    extension =>
      !incompatibleWithIdeExtensionShortHeaders.includes(extension) &&
      !breakingChangesExtensionShortHeaders.includes(extension)
  );

  // Overridden by `checkRequiredExtensionsUpdateForAssets`
  const isGDevelopUpdateNeeded = incompatibleWithIdeExtensionShortHeaders.some(
    extension => missingExtensionShortHeaders.includes(extension)
  );

  return {
    requiredExtensionShortHeaders,
    missingExtensionShortHeaders,
    outOfDateExtensionShortHeaders,
    breakingChangesExtensionShortHeaders,
    incompatibleWithIdeExtensionShortHeaders,
    safeToUpdateExtensions,
    unknownExtensionDependencies,
    isGDevelopUpdateNeeded,
  };
};

export const useExtensionUpdateAlertDialog = (): (({
  outOfDateExtensionShortHeaders: Array<ExtensionShortHeader>,
  project: gdProject,
  reason: 'asset' | 'extension' | 'behavior',
}) => Promise<string>) => {
  const { showConfirmation, showDeleteConfirmation } = useAlertDialog();
  const { currentlyRunningInAppTutorial } = React.useContext(
    InAppTutorialContext
  );
  return async ({
    project,
    outOfDateExtensionShortHeaders,
    reason,
  }: {|
    project: gdProject,
    outOfDateExtensionShortHeaders: Array<ExtensionShortHeader>,
    reason: 'asset' | 'extension' | 'behavior',
  |}): Promise<string> => {
    if (currentlyRunningInAppTutorial) {
      return 'skip';
    }
    const breakingChanges = new Map<
      ExtensionShortHeader,
      Array<ExtensionChange>
    >();
    for (const extension of outOfDateExtensionShortHeaders) {
      if (!project.hasEventsFunctionsExtensionNamed(extension.name)) {
        continue;
      }
      const installedVersion = project
        .getEventsFunctionsExtension(extension.name)
        .getVersion();
      const extensionBreakingChanges = getBreakingChanges(
        installedVersion,
        extension
      );
      if (extensionBreakingChanges.length > 0) {
        breakingChanges.set(extension, extensionBreakingChanges);
      }
    }
    const notBreakingExtensions = outOfDateExtensionShortHeaders.filter(
      extension => !breakingChanges.has(extension)
    );
    if (breakingChanges.size > 0) {
      // Extensions without breaking changes are not listed since it would make
      // the message more confusing.
      return (await showDeleteConfirmation({
        title: t`Breaking changes`,
        message:
          reason === 'asset'
            ? t`This asset requires updates to extensions that have breaking changes${'\n\n' +
                formatExtensionsBreakingChanges(breakingChanges) +
                '\n'}Do you want to update them now?`
            : reason === 'behavior'
            ? t`This behavior requires updates to extensions that have breaking changes${'\n\n' +
                formatExtensionsBreakingChanges(breakingChanges) +
                '\n'}Do you want to update them now?`
            : t`This extension requires updates to extensions that have breaking changes${'\n\n' +
                formatExtensionsBreakingChanges(breakingChanges) +
                '\n'}Do you want to update them now?`,
        confirmButtonLabel: t`Update the extension`,
        dismissButtonLabel: t`Abort`,
      }))
        ? 'update'
        : // Avoid to install assets which wouldn't work with the installed version.
          'abort';
    } else if (notBreakingExtensions.length > 0) {
      return (await showConfirmation({
        title: t`Extension update`,
        message:
          reason === 'asset'
            ? t`Before installing this asset, it's strongly recommended to update these extensions${'\n\n - ' +
                notBreakingExtensions
                  .map(extension => extension.fullName)
                  .join('\n - ') +
                '\n\n'}Do you want to update them now?`
            : reason === 'behavior'
            ? t`Before installing this behavior, it's strongly recommended to update these extensions${'\n\n - ' +
                notBreakingExtensions
                  .map(extension => extension.fullName)
                  .join('\n - ') +
                '\n\n'}Do you want to update them now?`
            : t`Before installing this extension, it's strongly recommended to update these extensions${'\n\n - ' +
                notBreakingExtensions
                  .map(extension => extension.fullName)
                  .join('\n - ') +
                '\n\n'}Do you want to update them now?`,
        confirmButtonLabel: t`Update the extension`,
        dismissButtonLabel: t`Skip the update`,
      }))
        ? 'update'
        : 'skip';
    } else {
      // The only extensions to update are the one chosen by users
      // and there is no breaking change.
      return 'update';
    }
  };
};

export type RequiredExtensionOwners =
  | Array<ObjectAsset>
  | Array<ExtensionShortHeader>
  | Array<BehaviorShortHeader>
  | Array<SerializedExtension>;

export const getRequiredExtensions = (
  requiredExtensionOwners: RequiredExtensionOwners
): Array<ExtensionDependency> => {
  return uniqBy(
    flatten(
      requiredExtensionOwners.map(owner => owner.requiredExtensions || [])
    ),
    ({ extensionName }) => extensionName
  );
};

export const useInstallExtension = (): (({
  importedSerializedExtensions: Array<SerializedExtension>,
  onExtensionInstalled: (extensionNames: Array<string>) => void,
  onWillInstallExtension: (extensionNames: Array<string>) => void,
  project: gdProject,
  reason: 'asset' | 'extension' | 'behavior',
  requiredExtensionInstallation: RequiredExtensionInstallation,
  updateMode: 'all' | 'safeOnly',
}) => Promise<boolean>) => {
  const showExtensionUpdateConfirmation = useExtensionUpdateAlertDialog();
  const { showAlert } = useAlertDialog();
  const eventsFunctionsExtensionsState = React.useContext(
    EventsFunctionsExtensionsContext
  );
  const { chooseExtensionChangesToKeep } = React.useContext(
    ExtensionChangesToKeepContext
  );

  return async ({
    project,
    requiredExtensionInstallation,
    importedSerializedExtensions,
    onWillInstallExtension,
    onExtensionInstalled,
    updateMode,
    reason,
  }: {|
    project: gdProject,
    requiredExtensionInstallation: RequiredExtensionInstallation,
    importedSerializedExtensions: Array<SerializedExtension>,
    onWillInstallExtension: (extensionNames: Array<string>) => void,
    onExtensionInstalled: (extensionNames: Array<string>) => void,
    updateMode: 'all' | 'safeOnly',
    reason: 'asset' | 'extension' | 'behavior',
  |}): Promise<boolean> => {
    if (requiredExtensionInstallation.isGDevelopUpdateNeeded) {
      showAlert({
        title: t`Could not install the extension`,
        message: t`Please upgrade the editor to the latest version.`,
      });
      return false;
    }
    const {
      outOfDateExtensionShortHeaders,
      safeToUpdateExtensions,
    } = requiredExtensionInstallation;
    const extensionUpdateAction =
      outOfDateExtensionShortHeaders.length === 0
        ? 'skip'
        : await showExtensionUpdateConfirmation({
            project,
            outOfDateExtensionShortHeaders:
              updateMode === 'all'
                ? outOfDateExtensionShortHeaders
                : safeToUpdateExtensions,
            reason,
          });
    if (extensionUpdateAction === 'abort') {
      return false;
    }
    return await installRequiredExtensions({
      requiredExtensionInstallation,
      shouldUpdateExtension: extensionUpdateAction === 'update',
      eventsFunctionsExtensionsState,
      project,
      onWillInstallExtension,
      onExtensionInstalled,
      importedSerializedExtensions,
      chooseExtensionChangesToKeep,
    });
  };
};

const filterMissingExtensions = (
  gd: libGDevelop,
  requiredExtensions: Array<ExtensionShortHeader>
): Array<ExtensionShortHeader> => {
  const loadedExtensionNames = mapVector(
    gd.asPlatform(gd.JsPlatform.get()).getAllPlatformExtensions(),
    extension => {
      return extension.getName();
    }
  );

  return requiredExtensions.filter(extension => {
    return !loadedExtensionNames.includes(extension.name);
  });
};

export type InstallRequiredExtensionsArgs = {|
  requiredExtensionInstallation: RequiredExtensionInstallation,
  shouldUpdateExtension: boolean,
  eventsFunctionsExtensionsState: EventsFunctionsExtensionsState,
  project: gdProject,
  onWillInstallExtension: (extensionNames: Array<string>) => void,
  onExtensionInstalled: (extensionNames: Array<string>) => void,
  importedSerializedExtensions: Array<SerializedExtension>,
  chooseExtensionChangesToKeep?: ChooseExtensionChangesToKeep,
|};

/**
 * @returns false if users cancelled the installation.
 */
export const installRequiredExtensions = async ({
  requiredExtensionInstallation,
  shouldUpdateExtension,
  eventsFunctionsExtensionsState,
  project,
  onWillInstallExtension,
  onExtensionInstalled,
  importedSerializedExtensions,
  chooseExtensionChangesToKeep,
}: InstallRequiredExtensionsArgs): Promise<boolean> => {
  const {
    requiredExtensionShortHeaders,
    missingExtensionShortHeaders,
    outOfDateExtensionShortHeaders,
    incompatibleWithIdeExtensionShortHeaders,
  } = requiredExtensionInstallation;

  if (
    missingExtensionShortHeaders.length === 0 &&
    outOfDateExtensionShortHeaders.length === 0 &&
    importedSerializedExtensions.length === 0
  ) {
    return true;
  }

  const neededExtensions = uniq(
    shouldUpdateExtension
      ? [
          ...missingExtensionShortHeaders,
          // Keep the installed version if the new one needs a more recent
          // version of GDevelop.
          ...outOfDateExtensionShortHeaders.filter(
            extensionShortHeader =>
              !incompatibleWithIdeExtensionShortHeaders.includes(
                extensionShortHeader
              )
          ),
        ]
      : missingExtensionShortHeaders
  ).filter(
    extensionShortHeader =>
      !importedSerializedExtensions.some(
        extension => extension.name === extensionShortHeader.name
      )
  );

  const downloadedSerializedExtensions = await Promise.all(
    neededExtensions.map(extensionShortHeader =>
      retryIfFailed({ times: 3 }, () => getExtension(extensionShortHeader))
    )
  );

  const extensionsToInstall = [
    ...importedSerializedExtensions,
    ...downloadedSerializedExtensions,
  ];
  const installedExtensions = chooseExtensionChangesToKeep
    ? await chooseExtensionChangesToKeep({
        project,
        serializedExtensions: extensionsToInstall,
      })
    : extensionsToInstall;
  if (!installedExtensions) {
    return false;
  }
  const installedExtensionNames = installedExtensions.map(
    extensions => extensions.name
  );
  onWillInstallExtension(installedExtensionNames);
  await addSerializedExtensionsToProject(
    eventsFunctionsExtensionsState,
    project,
    installedExtensions,
    {
      fromStoreExtensionNames: downloadedSerializedExtensions.map(
        extension => extension.name
      ),
      fromFileExtensionNames: importedSerializedExtensions.map(
        extension => extension.name
      ),
    }
  );
  onExtensionInstalled(installedExtensionNames);

  const stillMissingExtensions = filterMissingExtensions(
    gd,
    requiredExtensionShortHeaders
  );
  if (stillMissingExtensions.length) {
    throw new Error(
      'These extensions could not be installed: ' +
        missingExtensionShortHeaders.map(extension => extension.name).join(', ')
    );
  }
  return true;
};

/**
 * Add a serialized (JS object) events function extension to the project,
 * triggering reload of extensions.
 */
export const addSerializedExtensionsToProject = async (
  eventsFunctionsExtensionsState: EventsFunctionsExtensionsState,
  project: gdProject,
  serializedExtensions: Array<SerializedExtension>,
  {
    fromStoreExtensionNames,
    fromFileExtensionNames,
  }: {|
    fromStoreExtensionNames: Array<string>,
    fromFileExtensionNames: Array<string>,
  |}
): Promise<void> => {
  serializedExtensions.forEach(serializedExtension => {
    const { name } = serializedExtension;
    if (!name) throw new Error('Malformed extension (missing name).');
  });
  const newExtensionNames = serializedExtensions
    .map(({ name }) => name)
    .filter(name => !project.hasEventsFunctionsExtensionNamed(name));

  // Unserialize the extensions in the project. Let the project do it
  // (rather than adding extensions one by one) to allow dependencies between extensions.
  const serializedExtensionsElement = gd.Serializer.fromJSObject(
    serializedExtensions.map(getSerializedExtensionWithJsonEvents)
  );
  project.unserializeAndInsertExtensionsFrom(serializedExtensionsElement);
  serializedExtensionsElement.delete();

  // Keep track of extensions added from the extension store.
  fromStoreExtensionNames.forEach(extensionName => {
    if (!project.hasEventsFunctionsExtensionNamed(extensionName)) {
      return;
    }

    const eventsFunctionsExtension = project.getEventsFunctionsExtension(
      extensionName
    );
    eventsFunctionsExtension.setOrigin(
      'gdevelop-extension-store',
      extensionName
    );
  });
  // Keep track of extensions imported from a file, unless the file tells
  // where the extension comes from (for instance, the extension store).
  fromFileExtensionNames.forEach(extensionName => {
    if (!project.hasEventsFunctionsExtensionNamed(extensionName)) {
      return;
    }
    const serializedExtension = serializedExtensions.find(
      serializedExtension => serializedExtension.name === extensionName
    );
    if (serializedExtension && serializedExtension.origin) {
      return;
    }
    project
      .getEventsFunctionsExtension(extensionName)
      .setOrigin(IMPORTED_FILE_ORIGIN_NAME, extensionName);
  });

  // Sort the new extensions in the default folders ("GDevelop Store" or "Custom",
  // according to their origin) if the user kept them. Updated extensions stay
  // where they are.
  newExtensionNames.forEach(extensionName => {
    project.moveEventsFunctionsExtensionToDefaultFolder(extensionName);
  });

  // The variants of the custom objects (like the ones installed from the asset
  // store) get what a new version of the extension added to the default variant
  // (like the behaviors of the children).
  const objectTypes = [];
  serializedExtensions.forEach(({ name }) => {
    if (!project.hasEventsFunctionsExtensionNamed(name)) return;
    const eventsBasedObjects = project
      .getEventsFunctionsExtension(name)
      .getEventsBasedObjects();
    for (let index = 0; index < eventsBasedObjects.getCount(); index++) {
      objectTypes.push(
        gd.PlatformExtension.getObjectFullType(
          name,
          eventsBasedObjects.getAt(index).getName()
        )
      );
    }
  });
  complyVariantsToEventsBasedObjectOf(project, objectTypes);

  await eventsFunctionsExtensionsState.loadProjectEventsFunctionsExtensions(
    project
  );
  return;
};

const formatDependency = (dependency: ExtensionDependency) =>
  dependency.extensionVersion.length > 0
    ? dependency.extensionName + '-' + dependency.extensionVersion
    : dependency.extensionName;

/**
 * Open a dialog to choose an extension and install it in the project.
 */
export const useImportExtension = (): (({
  i18n: I18nType,
  onExtensionInstalled: (extensionNames: Array<string>) => void,
  onWillInstallExtension: (extensionNames: Array<string>) => void,
  project: gdProject,
  filePaths?: Array<string>,
  skipUserPrompts?: boolean,
}) => Promise<Array<string>>) => {
  const { showConfirmation, showAlert } = useAlertDialog();
  const eventsFunctionsExtensionsState = React.useContext(
    EventsFunctionsExtensionsContext
  );
  const installExtension = useInstallExtension();
  const {
    translatedExtensionShortHeadersByName: extensionShortHeadersByName,
  } = React.useContext(ExtensionStoreContext);

  return async ({
    i18n,
    project,
    onWillInstallExtension,
    onExtensionInstalled,
    filePaths,
    skipUserPrompts,
  }: {|
    i18n: I18nType,
    project: gdProject,
    onWillInstallExtension: (extensionNames: Array<string>) => void,
    onExtensionInstalled: (extensionNames: Array<string>) => void,
    filePaths?: Array<string>,
    skipUserPrompts?: boolean,
  |}): Promise<Array<string>> => {
    const eventsFunctionsExtensionOpener = eventsFunctionsExtensionsState.getEventsFunctionsExtensionOpener();
    if (!eventsFunctionsExtensionOpener) {
      return [];
    }
    try {
      const pathOrUrls =
        filePaths && filePaths.length > 0
          ? filePaths
          : await eventsFunctionsExtensionOpener.chooseEventsFunctionExtensionFile();
      if (pathOrUrls.length === 0) {
        return [];
      }
      const {
        results: importedSerializedExtensions,
      }: {
        results: Array<SerializedExtension>,
        errors: Array<any>,
      } = await PromisePool.withConcurrency(6)
        .for(pathOrUrls)
        .process<SerializedExtension>(async pathOrUrl => {
          return await eventsFunctionsExtensionOpener.readEventsFunctionExtensionFile(
            pathOrUrl
          );
        });
      const importedExtensionNames = importedSerializedExtensions.map(
        extension => extension.name
      );

      if (
        importedExtensionNames.some(extensionName =>
          project.hasEventsFunctionsExtensionNamed(extensionName)
        )
      ) {
        if (!skipUserPrompts) {
          const answer = await showConfirmation({
            title: t`Replace existing extension`,
            message: t`An extension with this name already exists in the project. Importing this extension will replace it.`,
            confirmButtonLabel: `Replace`,
          });
          if (!answer) {
            return [];
          }
        }
      } else {
        let hasConflictWithBuiltInExtension = false;
        const allExtensions = gd
          .asPlatform(gd.JsPlatform.get())
          .getAllPlatformExtensions();
        mapVector(allExtensions, extension => {
          if (importedExtensionNames.includes(extension.getName())) {
            hasConflictWithBuiltInExtension = true;
          }
        });
        if (hasConflictWithBuiltInExtension) {
          if (skipUserPrompts) {
            throw new Error(
              'The extension cannot be imported because it has the same name as a built-in extension.'
            );
          }
          await showAlert({
            title: t`Invalid name`,
            message: t`The extension can't be imported because it has the same name as a built-in extension.`,
          });
          return [];
        }
      }
      const requiredExtensions = getRequiredExtensions(
        importedSerializedExtensions
      ).filter(
        dependency => !importedExtensionNames.includes(dependency.extensionName)
      );
      const requiredExtensionInstallation = await checkRequiredExtensionsUpdate(
        {
          requiredExtensions,
          project,
          extensionShortHeadersByName,
          shouldAllowUnknownExtension: importedExtensionNames.length > 0,
        }
      );
      if (
        requiredExtensionInstallation.unknownExtensionDependencies.length > 0
      ) {
        if (skipUserPrompts) {
          throw new Error(
            'The extension cannot be imported because it has unknown dependencies: ' +
              requiredExtensionInstallation.unknownExtensionDependencies
                .map(formatDependency)
                .join(', ')
          );
        }
        await showAlert({
          title: t`Missing dependencies`,
          message: t`The extension cannot be imported because it has unknown dependencies: ${requiredExtensionInstallation.unknownExtensionDependencies
            .map(formatDependency)
            .join(', ')}`,
        });
      }
      const isNotImportedExtension = (
        extensionShortHeader: ExtensionShortHeader
      ) => !importedExtensionNames.includes(extensionShortHeader.name);
      // When users import an extension with its dependencies,
      // we should not try to get them from the extension store.
      requiredExtensionInstallation.breakingChangesExtensionShortHeaders = requiredExtensionInstallation.breakingChangesExtensionShortHeaders.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.incompatibleWithIdeExtensionShortHeaders = requiredExtensionInstallation.incompatibleWithIdeExtensionShortHeaders.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.missingExtensionShortHeaders = requiredExtensionInstallation.missingExtensionShortHeaders.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.outOfDateExtensionShortHeaders = requiredExtensionInstallation.outOfDateExtensionShortHeaders.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.requiredExtensionShortHeaders = requiredExtensionInstallation.requiredExtensionShortHeaders.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.safeToUpdateExtensions = requiredExtensionInstallation.safeToUpdateExtensions.filter(
        isNotImportedExtension
      );
      requiredExtensionInstallation.isGDevelopUpdateNeeded = requiredExtensionInstallation.incompatibleWithIdeExtensionShortHeaders.some(
        extension =>
          requiredExtensionInstallation.missingExtensionShortHeaders.includes(
            extension
          )
      );

      if (skipUserPrompts) {
        if (requiredExtensionInstallation.isGDevelopUpdateNeeded) {
          throw new Error(
            'Could not install the extension: please upgrade the editor to the latest version.'
          );
        }
        await installRequiredExtensions({
          requiredExtensionInstallation,
          shouldUpdateExtension: true,
          eventsFunctionsExtensionsState,
          project,
          onWillInstallExtension,
          onExtensionInstalled,
          importedSerializedExtensions,
        });
        return importedExtensionNames;
      }

      const wasExtensionInstalled = await installExtension({
        project,
        requiredExtensionInstallation,
        importedSerializedExtensions,
        onWillInstallExtension,
        onExtensionInstalled,
        updateMode: 'all',
        reason: 'extension',
      });
      if (!wasExtensionInstalled) {
        return [];
      }
      return importedExtensionNames;
    } catch (rawError) {
      if (skipUserPrompts) {
        throw rawError;
      }
      showErrorBox({
        message: i18n._(
          t`An error happened while loading this extension. Please check that it is a proper extension file and compatible with this version of GDevelop`
        ),
        rawError,
        errorId: 'extension-loading-error',
      });
      return [];
    }
  };
};
