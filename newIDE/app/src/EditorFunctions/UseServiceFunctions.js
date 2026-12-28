// @flow
import * as React from 'react';
import { type I18n as I18nType } from '@lingui/core';
import { t } from '@lingui/macro';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { SubscriptionContext } from '../Profile/Subscription/SubscriptionContext';
import EventsFunctionsExtensionsContext from '../EventsFunctionsExtensionsLoader/EventsFunctionsExtensionsContext';
import OnlineWebExportPipelineContext from '../ExportAndShare/OnlineWebExportPipelineContext';
import { getOnlineExportPipeline } from '../ExportAndShare/OnlineExportPipelines';
import OpenProjectContext from '../MainFrame/OpenProjectContext';
import UnsavedChangesContext from '../MainFrame/UnsavedChangesContext';
import useAlertDialog from '../UI/Alert/useAlertDialog';
import {
  makeServiceFunctions,
  type ServiceFunctions,
} from './ServiceFunctions';
import { makeEditorServiceOperationRunners } from './EditorServiceOperations';
import {
  ServiceOperationConfirmationDetails,
  getServiceOperationEffectMessage,
  makeConfirmationQueue,
  confirmWithUser,
  type UserConfirmation,
} from './ServiceOperationConfirmation';

const askInTurn = makeConfirmationQueue();

/**
 * `search_services` and `call_service` for the user and the project of the
 * editor. They are created once, and use the latest state of the editor.
 */
export const useServiceFunctions = ({
  project,
  i18n,
  userConfirmation,
  isAiOpeningProjectRef,
}: {|
  project: ?gdProject,
  i18n: I18nType,
  userConfirmation?: UserConfirmation,
  // Given by the AI of GDevelop: its chat follows the project it opens.
  isAiOpeningProjectRef?: { current: boolean },
|}): ServiceFunctions => {
  const authenticatedUser = React.useContext(AuthenticatedUserContext);
  const { openSubscriptionDialog } = React.useContext(SubscriptionContext);
  const { ensureLoadFinished } = React.useContext(
    EventsFunctionsExtensionsContext
  );
  const onlineWebExportPipeline = React.useContext(
    OnlineWebExportPipelineContext
  );
  const openProject = React.useContext(OpenProjectContext);
  const { hasUnsavedChanges } = React.useContext(UnsavedChangesContext);
  const { showConfirmation, showYesNoCancel } = useAlertDialog();

  const latest = {
    project,
    i18n,
    authenticatedUser,
    openSubscriptionDialog,
    ensureLoadFinished,
    onlineWebExportPipeline,
    openProject,
    hasUnsavedChanges,
    confirm: ({
      isAlwaysAsked,
      header,
      message,
      confirmButtonLabel,
    }: {|
      isAlwaysAsked: boolean,
      header?: React.Node,
      message: MessageDescriptor,
      confirmButtonLabel: MessageDescriptor,
    |}) =>
      // In turn, so that an answer for the chat applies to the next ones.
      askInTurn(() =>
        confirmWithUser({
          userConfirmation,
          isAlwaysAsked,
          header,
          message,
          confirmButtonLabel,
          showConfirmation,
          // $FlowFixMe[incompatible-type] - It answers 0, 1 or 2.
          showYesNoCancel,
        })
      ),
  };
  const latestRef = React.useRef(latest);
  latestRef.current = latest;

  return React.useMemo(
    () =>
      makeServiceFunctions({
        getUser: () => {
          const {
            profile,
            getAuthorizationHeader,
          } = latestRef.current.authenticatedUser;
          return profile ? { id: profile.id, getAuthorizationHeader } : null;
        },
        getOpenedProjectGameId: () => {
          const { project } = latestRef.current;
          return project ? project.getProjectUuid() : null;
        },
        confirmServiceOperation: (serviceOperation, parameters, effect) =>
          latestRef.current.confirm({
            isAlwaysAsked: effect === 'spend',
            header: (
              <ServiceOperationConfirmationDetails
                operationId={serviceOperation.id}
                parameters={parameters}
                openedProject={latestRef.current.project}
              />
            ),
            message: getServiceOperationEffectMessage(effect),
            confirmButtonLabel: t`Allow`,
          }),
        editorServiceOperationRunners: makeEditorServiceOperationRunners({
          getProject: () => latestRef.current.project,
          getI18n: () => latestRef.current.i18n,
          getAuthenticatedUser: () => latestRef.current.authenticatedUser,
          getOnlineExportPipeline: buildType =>
            buildType === 'web-build'
              ? latestRef.current.onlineWebExportPipeline
              : getOnlineExportPipeline(buildType),
          ensureExtensionsLoaded: () => latestRef.current.ensureLoadFinished(),
          openSubscriptionDialog: ({ analyticsMetadata }) =>
            latestRef.current.openSubscriptionDialog({ analyticsMetadata }),
          getOpenProject: () => latestRef.current.openProject,
          isAiOpeningProjectRef,
          confirmReplacingOpenedProject: ({ openedProjectName, projectName }) =>
            latestRef.current.confirm({
              isAlwaysAsked: latestRef.current.hasUnsavedChanges,
              message: latestRef.current.hasUnsavedChanges
                ? t`Open the project "${projectName}"? It replaces "${openedProjectName}", and the changes of "${openedProjectName}" which are not saved will be lost.`
                : t`Open the project "${projectName}"? It replaces "${openedProjectName}".`,
              confirmButtonLabel: t`Open the project`,
            }),
        }),
      }),
    [isAiOpeningProjectRef]
  );
};
