// @flow
import * as React from 'react';
import { type I18n as I18nType } from '@lingui/core';
import { t } from '@lingui/macro';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { SubscriptionContext } from '../Profile/Subscription/SubscriptionContext';
import EventsFunctionsExtensionsContext from '../EventsFunctionsExtensionsLoader/EventsFunctionsExtensionsContext';
import OnlineWebExportPipelineContext from '../ExportAndShare/OnlineWebExportPipelineContext';
import useAlertDialog from '../UI/Alert/useAlertDialog';
import {
  makeServiceFunctions,
  type ServiceFunctions,
} from './ServiceFunctions';
import { makeEditorServiceOperationRunners } from './EditorServiceOperations';
import { getServiceOperationConfirmationMessage } from './ServiceOperationConfirmation';

/**
 * `search_services` and `call_service` for the user and the project of the
 * editor. They are created once, and use the latest state of the editor.
 */
export const useServiceFunctions = ({
  project,
  i18n,
  confirmationTitle,
}: {|
  project: ?gdProject,
  i18n: I18nType,
  // Tells the user who is asking: the AI of GDevelop or an external agent.
  confirmationTitle: MessageDescriptor,
|}): ServiceFunctions => {
  const authenticatedUser = React.useContext(AuthenticatedUserContext);
  const { openSubscriptionDialog } = React.useContext(SubscriptionContext);
  const { ensureLoadFinished } = React.useContext(
    EventsFunctionsExtensionsContext
  );
  const onlineWebExportPipeline = React.useContext(
    OnlineWebExportPipelineContext
  );
  const { showConfirmation } = useAlertDialog();

  const latest = {
    project,
    i18n,
    authenticatedUser,
    openSubscriptionDialog,
    ensureLoadFinished,
    onlineWebExportPipeline,
    showConfirmation,
    confirmationTitle,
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
          latestRef.current.showConfirmation({
            title: latestRef.current.confirmationTitle,
            message: getServiceOperationConfirmationMessage({
              serviceOperation,
              parameters,
              effect,
              openedProject: latestRef.current.project,
            }),
            confirmButtonLabel: t`Allow`,
          }),
        editorServiceOperationRunners: makeEditorServiceOperationRunners({
          getProject: () => latestRef.current.project,
          getI18n: () => latestRef.current.i18n,
          getAuthenticatedUser: () => latestRef.current.authenticatedUser,
          getOnlineWebExportPipeline: () =>
            latestRef.current.onlineWebExportPipeline,
          ensureExtensionsLoaded: () => latestRef.current.ensureLoadFinished(),
          openSubscriptionDialog: ({ analyticsMetadata }) =>
            latestRef.current.openSubscriptionDialog({ analyticsMetadata }),
        }),
      }),
    []
  );
};
