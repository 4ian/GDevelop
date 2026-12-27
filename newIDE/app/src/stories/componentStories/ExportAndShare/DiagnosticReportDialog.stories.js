// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';

// Keep first as it creates the `global.gd` object:
import { testProject } from '../../GDevelopJsInitializerDecorator';

import DiagnosticReportDialog from '../../../ExportAndShare/DiagnosticReportDialog';

const gd: libGDevelop = global.gd;

export default {
  title: 'ExportAndShare/DiagnosticReportDialog',
  component: DiagnosticReportDialog,
};

/**
 * Shows the diagnostic report dialog with no errors.
 * The dialog displays a message indicating no issues were found.
 */
export const Empty = (): React.Node => (
  <DiagnosticReportDialog
    project={testProject.project}
    wholeProjectDiagnosticReport={testProject.project.getWholeProjectDiagnosticReport()}
    onClose={action('onClose')}
    onNavigateToLayoutEvent={action('onNavigateToLayoutEvent')}
    onNavigateToExternalEventsEvent={action('onNavigateToExternalEventsEvent')}
    onNavigateToExtensionEvent={action('onNavigateToExtensionEvent')}
  />
);
Empty.storyName = 'Empty (No errors)';

/**
 * Shows the diagnostic report dialog with navigation callbacks.
 * When errors are found, clicking on them will trigger navigation to the
 * corresponding event in the layout or external events sheet.
 */
export const WithNavigationCallbacks = (): React.Node => (
  <DiagnosticReportDialog
    project={testProject.project}
    wholeProjectDiagnosticReport={testProject.project.getWholeProjectDiagnosticReport()}
    onClose={action('onClose')}
    onNavigateToLayoutEvent={(layoutName, eventPath) => {
      action('onNavigateToLayoutEvent')({ layoutName, eventPath });
    }}
    onNavigateToExternalEventsEvent={(externalEventsName, eventPath) => {
      action('onNavigateToExternalEventsEvent')({
        externalEventsName,
        eventPath,
      });
    }}
    onNavigateToExtensionEvent={params => {
      action('onNavigateToExtensionEvent')(params);
    }}
  />
);
WithNavigationCallbacks.storyName = 'With navigation callbacks';

/**
 * Shows undeclared variables and a variable with the same name as an object.
 */
export const WithInvalidVariables = (): React.Node => {
  const [{ project, wholeProjectDiagnosticReport }] = React.useState(() => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const scene = project.insertNewLayout('Game Scene', 0);
    scene.getObjects().insertNewObject(project, 'Sprite', 'Coins', 0);
    scene.getVariables().insertNew('Coins', 0);
    scene.getVariables().insertNew('Score', 1);
    [['Coins', '1'], ['Score', 'Coins'], ['Lives', '3']].forEach(
      ([variableName, value], index) => {
        const event = scene
          .getEvents()
          .insertNewEvent(
            project,
            'BuiltinCommonInstructions::Standard',
            index
          );
        const instruction = new gd.Instruction();
        instruction.setType('SetNumberVariable');
        instruction.setParametersCount(3);
        instruction.setParameter(0, variableName);
        instruction.setParameter(1, '=');
        instruction.setParameter(2, value);
        gd.asStandardEvent(event)
          .getActions()
          .insert(instruction, 0);
        instruction.delete();
      }
    );

    // Generate the code to fill the report of the scene, as a preview does.
    const diagnosticReport = new gd.DiagnosticReport();
    const includeFiles = new gd.SetString();
    const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
    layoutCodeGenerator.generateLayoutCompleteCode(
      scene,
      includeFiles,
      diagnosticReport,
      true
    );
    layoutCodeGenerator.delete();
    includeFiles.delete();
    const wholeProjectDiagnosticReport: any = {
      hasAnyIssue: () => diagnosticReport.count() > 0,
      count: () => 1,
      get: () => diagnosticReport,
    };
    return { project, wholeProjectDiagnosticReport };
  });

  return (
    <DiagnosticReportDialog
      project={project}
      wholeProjectDiagnosticReport={wholeProjectDiagnosticReport}
      onClose={action('onClose')}
      onNavigateToLayoutEvent={action('onNavigateToLayoutEvent')}
      onNavigateToExternalEventsEvent={action(
        'onNavigateToExternalEventsEvent'
      )}
      onNavigateToExtensionEvent={action('onNavigateToExtensionEvent')}
    />
  );
};
WithInvalidVariables.storyName = 'With invalid variables';
