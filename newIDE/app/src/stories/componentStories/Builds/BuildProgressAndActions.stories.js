// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';

import BuildProgressAndActions from '../../../ExportAndShare/Builds/BuildProgressAndActions';
import {
  erroredCordovaBuild,
  pendingCordovaBuild,
  pendingElectronBuild,
  completeCordovaBuild,
  completeElectronBuild,
  completeWebBuild,
  game1,
} from '../../../fixtures/GDevelopServicesTestData';

export default {
  title: 'Builds/BuildProgressAndActions',
  component: BuildProgressAndActions,
  decorators: [paperDecorator],
};

export const Errored = (): React.Node => (
  <BuildProgressAndActions build={erroredCordovaBuild} game={game1} />
);

export const ErroredWithDetectedIssue = (): React.Node => (
  <BuildProgressAndActions
    build={{
      ...erroredCordovaBuild,
      detectedErrors: [{ code: 'ios-app-icon-wrong-size' }],
    }}
    game={game1}
  />
);

export const ErroredWithUnknownDetectedIssue = (): React.Node => (
  <BuildProgressAndActions
    build={{
      ...erroredCordovaBuild,
      detectedErrors: [{ code: 'some-future-error-code' }],
    }}
    game={game1}
  />
);

export const ErroredWithDetectedIssueAndHelpLink = (): React.Node => (
  <BuildProgressAndActions
    build={{
      ...erroredCordovaBuild,
      detectedErrors: [
        {
          code: 'ios-app-icon-wrong-size',
          helpUrl: 'https://wiki.gdevelop.io/gdevelop5/publishing/',
        },
      ],
    }}
    game={game1}
  />
);

export const PendingElectronBuild = (): React.Node => (
  <BuildProgressAndActions
    build={{ ...pendingElectronBuild, updatedAt: Date.now() }}
    game={game1}
  />
);

export const PendingCordovaBuild = (): React.Node => (
  <BuildProgressAndActions
    build={{ ...pendingCordovaBuild, updatedAt: Date.now() }}
    game={game1}
  />
);

export const SlowPendingCordovaBuild = (): React.Node => (
  <BuildProgressAndActions
    build={{ ...pendingCordovaBuild, updatedAt: Date.now() - 1000 * 400 }}
    game={game1}
  />
);

export const TimedOutPendingCordovaBuild = (): React.Node => (
  <BuildProgressAndActions
    build={{ ...pendingCordovaBuild, updatedAt: Date.now() - 1000 * 3600 * 24 }}
    game={game1}
  />
);

export const CompleteCordovaBuild = (): React.Node => (
  <BuildProgressAndActions build={completeCordovaBuild} game={game1} />
);

export const CompleteElectronBuild = (): React.Node => (
  <BuildProgressAndActions build={completeElectronBuild} game={game1} />
);

export const CompleteElectronBuildWithOnlyWindowsZip = (): React.Node => (
  <BuildProgressAndActions
    build={{
      ...completeElectronBuild,
      targets: ['winZip'],
      windowsExeKey: undefined,
      macosZipKey: undefined,
      linuxAppImageKey: undefined,
      windowsZipKey:
        '29ffb575-a8f9-42ba-9d28-634eaf37eb50/Expand When Four-1_0_0-windows.zip',
    }}
    game={game1}
  />
);

export const CompleteUnpublishedWebBuild = (): React.Node => (
  <BuildProgressAndActions
    build={completeWebBuild}
    game={{ ...game1, publicWebBuildId: 'other-build-id' }}
  />
);

export const CompletePublishedWebBuild = (): React.Node => (
  <BuildProgressAndActions
    build={completeWebBuild}
    game={{ ...game1, publicWebBuildId: completeWebBuild.id }}
  />
);
