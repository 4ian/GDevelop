// @flow
import { type I18n as I18nType } from '@lingui/core';
import { type BuildType } from '../Utils/GDevelopServices/Build';
import { getProjectPropertiesErrors } from '../Utils/ProjectErrorsChecker';
import { scanProjectForValidationErrors } from '../Utils/EventsValidationScanner';
import {
  androidIconSizes,
  desktopIconSizes,
} from '../PlatformSpecificAssetsEditor/PlatformSpecificAssets';

const gd: libGDevelop = global.gd;

/**
 * What the Share dialog checks or warns about before a build, and what its
 * diagnostic report shows, as a list an agent can read and correct: each
 * problem says how to fix it with the tools of the agent.
 */
export type ProjectBuildProblem = {|
  // An error stops the build, like in the Share dialog.
  severity: 'error' | 'warning',
  problem: string,
  fix: string,
|};

const MAX_PROBLEMS_OF_A_KIND = 10;
const MAX_SENTENCE_LENGTH = 150;

const limitProblems = (
  problems: Array<ProjectBuildProblem>,
  whatTheyAre: string
): Array<ProjectBuildProblem> =>
  problems.length <= MAX_PROBLEMS_OF_A_KIND
    ? problems
    : [
        ...problems.slice(0, MAX_PROBLEMS_OF_A_KIND),
        {
          severity: 'warning',
          problem: `${problems.length -
            MAX_PROBLEMS_OF_A_KIND} other ${whatTheyAre} are not listed.`,
          fix: 'Fix the ones listed, then check again.',
        },
      ];

const getPropertiesProblems = (
  i18n: I18nType,
  project: gdProject
): Array<ProjectBuildProblem> => {
  const projectErrors = getProjectPropertiesErrors(i18n, project);
  return Object.keys(projectErrors).flatMap(propertyName =>
    projectErrors[propertyName].map(({ message }) => ({
      severity: 'error',
      problem: message,
      fix:
        'Change it with change_project_properties_resources (inspect_project_properties_resources shows the current value).',
    }))
  );
};

const getPackageNameProblems = (
  project: gdProject,
  buildTypes: Array<BuildType>
): Array<ProjectBuildProblem> => {
  const packageName = project.getPackageName();
  const isForMobile = buildTypes.includes('cordova-build');
  if (
    !packageName.includes('com.example') ||
    (!isForMobile && !buildTypes.includes('electron-build'))
  )
    return [];
  return [
    {
      severity: 'warning',
      problem: isForMobile
        ? `The package name is still the default one ("${packageName}"): Google Play refuses an app whose package name has com.example, and it cannot be changed once the app is published.`
        : `The package name is still the default one ("${packageName}"): it identifies the app on the computer of the players.`,
      fix:
        'Set a unique `packageName` like com.studioname.gamename with change_project_properties_resources (ask the user for the studio name).',
    },
  ];
};

const getIconProblems = (
  project: gdProject,
  buildTypes: Array<BuildType>
): Array<ProjectBuildProblem> => {
  const platformSpecificAssets = project.getPlatformSpecificAssets();
  const hasIcon = (platform: string, sizes: Array<number>) =>
    sizes.some(size => !!platformSpecificAssets.get(platform, `icon-${size}`));
  return [
    buildTypes.includes('cordova-build') &&
    !hasIcon('android', androidIconSizes)
      ? 'Android'
      : null,
    buildTypes.includes('electron-build') &&
    !hasIcon('desktop', desktopIconSizes)
      ? 'desktop'
      : null,
  ]
    .filter(Boolean)
    .map(platformName => ({
      severity: 'warning',
      problem: `The game has no ${platformName} icon: the build will have the GDevelop icon.`,
      fix:
        'Icons are set by the user: tell them to open the game properties, tab "Icons", and to generate the icons from one image.',
    }));
};

const getEventsProblems = (project: gdProject): Array<ProjectBuildProblem> =>
  limitProblems(
    scanProjectForValidationErrors(project).map(validationError => {
      const instructionName = validationError.isCondition
        ? 'condition'
        : 'action';
      const where = `${validationError.locationType} "${
        validationError.locationName
      }"`;
      const sentence = validationError.instructionSentence.slice(
        0,
        MAX_SENTENCE_LENGTH
      );
      return {
        severity: 'warning',
        problem:
          validationError.type === 'missing-instruction'
            ? `In the events of ${where}, the ${instructionName} "${
                validationError.instructionType
              }" does not exist: its extension is not installed.`
            : `In the events of ${where}, a parameter of the ${instructionName} "${sentence}" is missing or invalid${
                validationError.parameterValue
                  ? ` ("${validationError.parameterValue}")`
                  : ''
              }.`,
        fix: `Read these events and correct or delete this ${instructionName}.`,
      };
    }),
    'invalid events'
  );

const getRequiredBehaviorsProblems = (
  project: gdProject
): Array<ProjectBuildProblem> => {
  const invalidProperties = gd.WholeProjectRefactorer.findInvalidRequiredBehaviorProperties(
    project
  );
  const problems: Array<ProjectBuildProblem> = [];
  for (let index = 0; index < invalidProperties.size(); index++) {
    const invalidProperty = invalidProperties.at(index);
    const objectName = invalidProperty.getSourceObject().getName();
    const expectedType = invalidProperty.getExpectedBehaviorTypeName();
    const possibleBehaviorNames = gd.WholeProjectRefactorer.getBehaviorsWithType(
      invalidProperty.getSourceObject(),
      expectedType
    ).toJSArray();
    problems.push({
      severity: 'warning',
      problem: `The behavior "${invalidProperty
        .getSourceBehaviorContent()
        .getName()}" of the object "${objectName}" needs a behavior of type ${expectedType} in its property "${invalidProperty.getSourcePropertyName()}".`,
      fix: possibleBehaviorNames.length
        ? `Set this property to ${possibleBehaviorNames
            .map(name => `"${name}"`)
            .join(' or ')} with change_behavior_property.`
        : `Add a behavior of type ${expectedType} to "${objectName}" with add_behavior, then set this property to its name with change_behavior_property.`,
    });
  }
  return limitProblems(problems, 'behaviors with a missing required behavior');
};

const getResourcesProblems = (
  project: gdProject
): Array<ProjectBuildProblem> => {
  const resourcesManager = project.getResourcesManager();
  const resourcesInUse = new gd.ResourcesInUseHelper(resourcesManager);
  gd.ResourceExposer.exposeWholeProjectResources(project, resourcesInUse);
  const usedResourceNames = resourcesInUse.getAllResources().toJSArray();
  resourcesInUse.delete();
  return limitProblems(
    usedResourceNames
      .filter(
        resourceName =>
          !!resourceName &&
          (!resourcesManager.hasResource(resourceName) ||
            !resourcesManager.getResource(resourceName).getFile())
      )
      .map(resourceName => ({
        severity: 'warning',
        problem: `The resource "${resourceName}" is used by the game but has no file in the project: it will be missing in the build.`,
        fix:
          'Add it again with change_project_properties_resources, or change what uses it.',
      })),
    'resources without a file'
  );
};

/**
 * The problems of a project to solve before building it for these kinds of
 * builds.
 */
export const getProjectBuildProblems = ({
  project,
  i18n,
  buildTypes,
}: {|
  project: gdProject,
  i18n: I18nType,
  buildTypes: Array<BuildType>,
|}): Array<ProjectBuildProblem> => [
  ...getPropertiesProblems(i18n, project),
  ...getPackageNameProblems(project, buildTypes),
  ...getIconProblems(project, buildTypes),
  ...getResourcesProblems(project),
  ...getRequiredBehaviorsProblems(project),
  ...getEventsProblems(project),
];
