// @flow
import { type I18n as I18nType } from '@lingui/core';
import { type BuildType } from '../Utils/GDevelopServices/Build';
import { getProjectPropertiesErrors } from '../Utils/ProjectErrorsChecker';
import { scanProjectForValidationErrors } from '../Utils/EventsValidationScanner';
import {
  getProjectBuildWarnings,
  type ProjectBuildWarningKind,
} from '../Utils/ProjectBuildWarnings';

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

const fixByBuildWarningKind: {
  [ProjectBuildWarningKind]: string,
} = {
  'default-package-name':
    'Set a unique `packageName` like com.studioname.gamename with change_project_properties_resources (ask the user for the studio name).',
  'missing-icon':
    'Icons are set by the user: tell them to open the game properties, tab "Icons", and to generate the icons from one image.',
  'resources-without-file':
    'Add them again with change_project_properties_resources, or change what uses them.',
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
  ...getProjectBuildWarnings(i18n, project, buildTypes).map(
    ({ kind, message }): ProjectBuildProblem => ({
      severity: 'warning',
      problem: message,
      fix: fixByBuildWarningKind[kind],
    })
  ),
  ...getRequiredBehaviorsProblems(project),
  ...getEventsProblems(project),
];
