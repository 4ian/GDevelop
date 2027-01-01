// @flow
import { t } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';
import { type BuildType } from './GDevelopServices/Build';
import {
  androidIconSizes,
  desktopIconSizes,
} from '../PlatformSpecificAssetsEditor/PlatformSpecificAssets';

const gd: libGDevelop = global.gd;

export type ProjectBuildWarningKind =
  | 'default-package-name'
  | 'missing-icon'
  | 'resources-without-file';

export type ProjectBuildWarning = {|
  kind: ProjectBuildWarningKind,
  message: string,
|};

const MAX_LISTED_RESOURCES = 10;

const getResourceNamesWithoutFile = (project: gdProject): Array<string> => {
  const resourcesManager = project.getResourcesManager();
  const resourcesInUse = new gd.ResourcesInUseHelper(resourcesManager);
  gd.ResourceExposer.exposeWholeProjectResources(project, resourcesInUse);
  const usedResourceNames = resourcesInUse.getAllResources().toJSArray();
  resourcesInUse.delete();
  return usedResourceNames.filter(
    resourceName =>
      !!resourceName &&
      (!resourcesManager.hasResource(resourceName) ||
        !resourcesManager.getResource(resourceName).getFile())
  );
};

/**
 * What does not stop an export of the project for these kinds of builds, but
 * that the user should know before (unlike `getProjectPropertiesErrors`, which
 * stop it). The resources are checked whatever the kinds of builds.
 */
export const getProjectBuildWarnings = (
  i18n: I18nType,
  project: gdProject,
  buildTypes: Array<BuildType>
): Array<ProjectBuildWarning> => {
  const warnings: Array<ProjectBuildWarning> = [];
  const isForMobile =
    buildTypes.includes('cordova-build') ||
    buildTypes.includes('cordova-ios-build');
  const isForAndroid = buildTypes.includes('cordova-build');
  const isForDesktop = buildTypes.includes('electron-build');

  if (
    project.getPackageName().includes('com.example') &&
    (isForMobile || isForDesktop)
  ) {
    warnings.push({
      kind: 'default-package-name',
      message: i18n._(
        isForMobile
          ? t`The package name begins with com.example, make sure you replace it with an unique one to be able to publish your game on app stores.`
          : t`The package name begins with com.example, make sure you replace it with an unique one, else installing your game might overwrite other games.`
      ),
    });
  }

  const platformSpecificAssets = project.getPlatformSpecificAssets();
  const hasIcon = (platform: string, sizes: Array<number>) =>
    sizes.some(size => !!platformSpecificAssets.get(platform, `icon-${size}`));
  if (isForAndroid && !hasIcon('android', androidIconSizes)) {
    warnings.push({
      kind: 'missing-icon',
      message: i18n._(
        t`The game has no Android icon: the app will have the GDevelop icon. Set the icons in the game properties.`
      ),
    });
  }
  if (isForDesktop && !hasIcon('desktop', desktopIconSizes)) {
    warnings.push({
      kind: 'missing-icon',
      message: i18n._(
        t`The game has no desktop icon: the app will have the GDevelop icon. Set the icons in the game properties.`
      ),
    });
  }

  const resourceNames = getResourceNamesWithoutFile(project);
  if (resourceNames.length) {
    const resourcesCount = resourceNames.length;
    const listedResourceNames =
      resourceNames
        .slice(0, MAX_LISTED_RESOURCES)
        .map(resourceName => `"${resourceName}"`)
        .join(', ') + (resourcesCount > MAX_LISTED_RESOURCES ? ', …' : '');
    warnings.push({
      kind: 'resources-without-file',
      message: i18n._(
        t`${resourcesCount} resource(s) used by the game have no file in the project and will be missing in the exported game: ${listedResourceNames}`
      ),
    });
  }

  return warnings;
};

/**
 * If the game saves something on the device of its players which could also be
 * saved online. Not one of the warnings: there is nothing to fix.
 */
export const shouldSuggestCloudSaves = (project: gdProject): boolean => {
  if (project.areCloudSavesEnabled() || project.isStorageSharedWithOtherGames())
    return false;

  return gd.UsedExtensionsFinder.scanProject(project)
    .getUsedExtensions()
    .toNewVectorString()
    .toJSArray()
    .some(
      extensionName =>
        extensionName === 'BuiltinFile' || extensionName === 'SaveState'
    );
};
