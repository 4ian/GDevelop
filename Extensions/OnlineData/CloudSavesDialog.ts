namespace gdjs {
  /** @category Other extensions > Online Data */
  export namespace onlineData {
    /** @internal */
    export type CloudSaveChoice = 'device' | 'cloud';

    /** The player can be tapping or pressing keys when the dialog appears. */
    const ignoredInputsDurationInMs = 700;

    const fontFamily =
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

    const formatDate = (timestamp: number | null): string =>
      timestamp
        ? `Saved on ${new Date(timestamp).toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}`
        : 'Date unknown';

    const createChoiceButton = ({
      id,
      label,
      description,
      isMostRecent,
    }: {
      id: string;
      label: string;
      description: string;
      isMostRecent: boolean;
    }): HTMLButtonElement => {
      const button = document.createElement('button');
      button.id = id;
      button.type = 'button';
      Object.assign(button.style, {
        flex: '1 1 200px',
        display: 'flex',
        flexDirection: 'column',
        minHeight: '88px',
        padding: '12px 16px',
        border: '2px solid #7046EC',
        borderRadius: '8px',
        backgroundColor: isMostRecent ? '#7046EC' : '#FFFFFF',
        color: isMostRecent ? '#FFFFFF' : '#1D1D26',
        fontFamily,
        fontSize: '16px',
        lineHeight: '1.4',
        textAlign: 'left',
        cursor: 'pointer',
        touchAction: 'manipulation',
      });

      const labelElement = document.createElement('div');
      labelElement.textContent = label;
      labelElement.style.fontWeight = 'bold';
      button.appendChild(labelElement);

      const descriptionElement = document.createElement('div');
      descriptionElement.textContent = description;
      Object.assign(descriptionElement.style, {
        marginTop: '4px',
        fontSize: '14px',
        overflowWrap: 'anywhere',
      });
      button.appendChild(descriptionElement);

      if (isMostRecent) {
        const mostRecentElement = document.createElement('div');
        mostRecentElement.textContent = 'Most recent';
        Object.assign(mostRecentElement.style, {
          marginTop: '4px',
          fontSize: '14px',
          fontWeight: 'bold',
        });
        button.appendChild(mostRecentElement);
      }

      button.addEventListener('focus', () => {
        button.style.outline = '3px solid #1D1D26';
        button.style.outlineOffset = '2px';
      });
      button.addEventListener('blur', () => {
        button.style.outline = 'none';
      });
      return button;
    };

    /**
     * Ask the player which progress to continue, when it changed both on this
     * device and in the cloud.
     *
     * @returns null if the dialog can't be displayed.
     * @internal
     */
    export const askCloudSaveChoice = (
      runtimeGame: gdjs.RuntimeGame,
      {
        saveStateName,
        deviceDate,
        cloudDate,
        cloudDeviceName,
      }: {
        /** Null for the storages of the game. */
        saveStateName: string | null;
        deviceDate: number | null;
        cloudDate: number;
        cloudDeviceName: string;
      }
    ): Promise<CloudSaveChoice | null> => {
      const domElementContainer = runtimeGame
        .getRenderer()
        .getDomElementContainer();
      if (!domElementContainer) return Promise.resolve(null);

      const overlay = document.createElement('div');
      overlay.id = 'cloud-save-dialog-container';
      Object.assign(overlay.style, {
        // The game can be much smaller than the screen of a phone.
        position: 'fixed',
        inset: '0',
        display: 'flex',
        padding: '16px',
        boxSizing: 'border-box',
        overflow: 'auto',
        backgroundColor: 'rgba(14, 6, 45, 0.7)',
        zIndex: '3',
        pointerEvents: 'all',
      });

      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'cloud-save-dialog-title');
      dialog.setAttribute('aria-describedby', 'cloud-save-dialog-text');
      dialog.tabIndex = -1;
      Object.assign(dialog.style, {
        margin: 'auto',
        width: '100%',
        maxWidth: '560px',
        padding: '24px',
        boxSizing: 'border-box',
        borderRadius: '8px',
        boxShadow: '0px 4px 4px rgba(0, 0, 0, 0.25)',
        backgroundColor: '#FFFFFF',
        color: '#1D1D26',
        fontFamily,
        outline: 'none',
      });

      const title = document.createElement('h1');
      title.id = 'cloud-save-dialog-title';
      title.textContent = 'Which progress do you want to continue?';
      Object.assign(title.style, {
        margin: '0 0 8px',
        fontSize: '22px',
        lineHeight: '1.3',
      });
      dialog.appendChild(title);

      const text = document.createElement('p');
      text.id = 'cloud-save-dialog-text';
      text.textContent =
        (saveStateName !== null
          ? `The save "${saveStateName}" is not the same on this device and in the cloud.`
          : 'Your progress is not the same on this device and in the cloud.') +
        ' The one you do not choose will be replaced.';
      Object.assign(text.style, {
        margin: '0 0 16px',
        fontSize: '16px',
        lineHeight: '1.4',
        overflowWrap: 'anywhere',
      });
      dialog.appendChild(text);

      const buttonsContainer = document.createElement('div');
      Object.assign(buttonsContainer.style, {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
      });
      const deviceButton = createChoiceButton({
        id: 'cloud-save-dialog-device-button',
        label: 'Continue from this device',
        description: formatDate(deviceDate),
        isMostRecent: !!deviceDate && deviceDate >= cloudDate,
      });
      const cloudButton = createChoiceButton({
        id: 'cloud-save-dialog-cloud-button',
        label: 'Continue from the cloud',
        description:
          formatDate(cloudDate) +
          (cloudDeviceName ? `, with ${cloudDeviceName}` : ''),
        isMostRecent: !!deviceDate && deviceDate < cloudDate,
      });
      buttonsContainer.appendChild(deviceButton);
      buttonsContainer.appendChild(cloudButton);
      dialog.appendChild(buttonsContainer);
      overlay.appendChild(dialog);

      return new Promise((resolve) => {
        const displayedAt = Date.now();
        const choose = (choice: CloudSaveChoice) => {
          if (Date.now() - displayedAt < ignoredInputsDurationInMs) return;
          overlay.remove();
          // The game did not know that the keys were released.
          runtimeGame.getInputManager().clearAllPressedKeys();
          const canvas = runtimeGame.getRenderer().getCanvas();
          if (canvas) canvas.focus();
          resolve(choice);
        };
        deviceButton.addEventListener('click', () => choose('device'));
        cloudButton.addEventListener('click', () => choose('cloud'));

        dialog.addEventListener('keydown', (event) => {
          // Keep the focus in the dialog.
          const isGoingToOtherButton =
            event.key === 'Tab' || event.key.startsWith('Arrow');
          if (!isGoingToOtherButton) return;
          event.preventDefault();
          (document.activeElement === deviceButton
            ? cloudButton
            : deviceButton
          ).focus();
        });

        domElementContainer.appendChild(overlay);
        // Not a button, as the player could be pressing the Enter or Space key.
        dialog.focus({ preventScroll: true });
      });
    };
  }
}
