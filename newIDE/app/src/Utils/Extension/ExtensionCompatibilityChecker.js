// @flow
import semverSatisfies from 'semver/functions/satisfies';
import semverGreaterThan from 'semver/functions/gt';
import semverValid from 'semver/functions/valid';
import {
  type ExtensionShortHeader,
  type BehaviorShortHeader,
  type ObjectShortHeader,
} from '../GDevelopServices/Extension';

export type ExtensionChange = { version: string, changes: string };

/**
 * Check if the IDE version satisfies the required version.
 */
export const isCompatibleWithGDevelopVersion = (
  ideVersion: string,
  requiredGDevelopVersion: ?string
): boolean =>
  requiredGDevelopVersion
    ? // The mobile app is versioned like "5.6.288-mobile" but has the features
      // of 5.6.288, whereas semver orders it before 5.6.288.
      semverSatisfies(
        ideVersion.replace(/-mobile.*$/, ''),
        requiredGDevelopVersion,
        { includePrerelease: true }
      )
    : true;

export const getBreakingChanges = (
  installedVersion: string,
  extension: ExtensionShortHeader | BehaviorShortHeader | ObjectShortHeader
): Array<ExtensionChange> => {
  if (!extension.changelog) {
    return [];
  }
  const breakingChanges = [];
  for (const { version, breaking } of extension.changelog) {
    if (
      breaking &&
      (!semverValid(version) ||
        !semverValid(installedVersion) ||
        semverGreaterThan(version, installedVersion))
    ) {
      breakingChanges.push({ version, changes: breaking });
    }
  }
  return breakingChanges;
};

export const formatExtensionsBreakingChanges = (
  extensionsBreakingChanges: Map<ExtensionShortHeader, Array<ExtensionChange>>
): string => {
  let formattedChanges = '';
  for (const [extension, breakingChanges] of extensionsBreakingChanges) {
    formattedChanges += '- ' + extension.fullName + '\n';
    formattedChanges += formatBreakingChanges(breakingChanges, '  ');
  }
  return formattedChanges;
};

export const formatBreakingChanges = (
  extensionChange: Array<ExtensionChange>,
  indentation: string = ''
): string => {
  let formattedChanges = '';
  for (const breakingChange of extensionChange) {
    formattedChanges += formatChange(breakingChange.changes, indentation);
  }
  return formattedChanges;
};

const formatChange = (change: string, indentation: string) =>
  indentation + change.replace(/\n/g, '\n' + indentation) + '\n';

export const formatOldBreakingChanges = (
  installedVersion: string,
  extension: ExtensionShortHeader | BehaviorShortHeader | ObjectShortHeader
): string => {
  if (!extension.changelog) {
    return '';
  }
  const extensionsBreakingChanges: Array<ExtensionChange> = [];
  for (const { version, breaking } of extension.changelog) {
    if (breaking && !semverGreaterThan(version, installedVersion)) {
      extensionsBreakingChanges.push({ version, changes: breaking });
    }
  }
  let formattedChanges = '';
  for (const { version, changes } of extensionsBreakingChanges) {
    formattedChanges += '- ' + version + '\n';
    formattedChanges += formatChange(changes, '  ');
  }
  return formattedChanges;
};
