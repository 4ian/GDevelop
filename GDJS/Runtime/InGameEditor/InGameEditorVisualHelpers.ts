namespace gdjs {
  const cubeIconUrl =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7zM3.5 7l8.5 4.5L20.5 7M12 11.5v10"/></svg>'
    );

  type DrawVisualHelper = (painter: gdjs.VisualHelperPainter) => void;

  /** Draws the visual helpers of the objects selected in the editor. */
  class InGameEditorVisualHelpers {
    private _painters = new Map<gdjs.RuntimeObject, gdjs.VisualHelperPainter>();
    private _areShown = true;

    update(editor: gdjs.InGameEditor): void {
      const drawersByObject = new Map<
        gdjs.RuntimeObject3D,
        Array<DrawVisualHelper>
      >();
      for (const object of editor.getSelectedObjects()) {
        if (!gdjs.Base3DHandler.is3D(object)) continue;
        const object3D = object as gdjs.RuntimeObject3D;
        const drawers = this._getDrawers(object3D);
        if (drawers.length > 0) drawersByObject.set(object3D, drawers);
      }
      if (drawersByObject.size > 0) this._showToolbar(editor);
      if (!this._areShown) drawersByObject.clear();

      this._painters.forEach((painter, object) => {
        if (!drawersByObject.has(object as gdjs.RuntimeObject3D)) {
          painter.dispose();
          this._painters.delete(object);
        }
      });
      drawersByObject.forEach((drawers, object) => {
        let painter = this._painters.get(object);
        if (!painter) {
          painter = new gdjs.VisualHelperPainter(object);
          this._painters.set(object, painter);
        }
        this._redraw(editor, painter, drawers);
      });
    }

    clear(): void {
      this._painters.forEach((painter) => painter.dispose());
      this._painters.clear();
    }

    private _getDrawers(object: gdjs.RuntimeObject3D): Array<DrawVisualHelper> {
      const drawers: Array<DrawVisualHelper> = [];
      const objectHelper = gdjs.visualHelpers.get(object.type);
      if (objectHelper) {
        drawers.push((painter) => objectHelper(painter, object, null));
      }
      const objectData: ObjectData | undefined = object
        .getInstanceContainer()
        ._objects.get(object.getName());
      for (const { name, type } of objectData ? objectData.behaviors : []) {
        const behaviorHelper = gdjs.visualHelpers.get(type);
        const behavior = object.getBehavior(name);
        if (behaviorHelper && behavior) {
          drawers.push((painter) => behaviorHelper(painter, object, behavior));
        }
      }
      return drawers;
    }

    private _redraw(
      editor: gdjs.InGameEditor,
      painter: gdjs.VisualHelperPainter,
      drawers: Array<DrawVisualHelper>
    ): void {
      painter.redraw(() => {
        for (const draw of drawers) {
          try {
            draw(painter);
          } catch (error) {
            editor.getRuntimeGame().reportInGameEditorExtensionError(error, {
              phase: 'visualHelper',
            });
          }
        }
      });
    }

    private _showToolbar(editor: gdjs.InGameEditor): void {
      editor.showToolbar('VisualHelpers', [
        {
          type: 'button',
          id: 'ToggleVisualHelpers',
          tooltip: 'Show or hide the collision shapes and other helpers',
          iconUrl: cubeIconUrl,
          isActive: this._areShown,
          onClick: () => {
            this._areShown = !this._areShown;
          },
        },
      ]);
    }
  }

  const visualHelpers = new InGameEditorVisualHelpers();
  gdjs.registerInGameEditorPostStepCallback((editor) =>
    visualHelpers.update(editor)
  );
  // The scene only runs when the game is not paused by the editor anymore.
  gdjs.registerRuntimeScenePreEventsCallback(() => visualHelpers.clear());
}
