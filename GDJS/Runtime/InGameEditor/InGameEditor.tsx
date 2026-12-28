namespace gdjs {
  const logger = new gdjs.Logger('In-Game editor');

  type HChild = HTMLElement | string | null | false | undefined;

  /**
   * A minimal utility to define DOM elements.
   * Children can be arrays, and empty children (null, false) are skipped.
   * Also copied in InGameDebugger.tsx and PreviewVideoRecordingToolbar.tsx.
   */
  function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs: {
      style?: Partial<CSSStyleDeclaration>;
      onClick?: () => void;
    } | null,
    ...nodes: (HChild | HChild[])[]
  ): HTMLElement {
    const node = document.createElement(tag);
    const attributes = attrs || {};
    Object.keys(attributes).forEach((key) => {
      if (key === 'style') {
        for (const [styleName, value] of Object.entries(attributes.style!)) {
          node.style[styleName] = value;
        }
      } else if (key === 'onClick') {
        node.addEventListener('click', attributes[key]!);
      } else {
        node.setAttribute(key, '' + attributes[key]);
      }
    });

    for (const child of nodes) {
      for (const element of Array.isArray(child) ? child : [child]) {
        if (element) node.append(element);
      }
    }
    return node;
  }

  /**
   * Adapt the Three.js TransformControls gizmos so that the axis are in the same direction as in GDevelop.
   * This does not change the way the controls work (notably when dragged), it's only a visual adaptation.
   */
  const patchAxesOnTransformControlsGizmos = (
    controls: THREE_ADDONS.TransformControls
  ) => {
    const gizmoRoot = controls && (controls as any)._gizmo;
    if (!gizmoRoot) return;

    // Flip gizmo (visual), picker (raycast), and helper (guide lines)
    const groupsToFlip = ['gizmo', 'picker', 'helper'];

    // Bake axis reflections into geometry so per-frame handle scaling
    // inside TransformControlsGizmo.updateMatrixWorld() won't undo it.
    const flipY = new THREE.Matrix4().makeScale(1, -1, 1);
    const flipX = new THREE.Matrix4().makeScale(-1, 1, 1);

    // For translate mode: flip Y-axis handles
    const shouldFlipYByName = (name) =>
      name === 'Y' || name === 'XY' || name === 'YZ';

    // For scale mode: flip X-axis handles
    const shouldFlipXByName = (name) =>
      name === 'X' || name === 'XY' || name === 'XZ';

    // Process translate mode (flip Y)
    for (const group of groupsToFlip) {
      const root = gizmoRoot[group] && gizmoRoot[group]['translate'];
      if (!root) continue;

      root.traverse((obj) => {
        if (!obj || !obj.geometry) return;
        const name = obj.name || '';
        if (!shouldFlipYByName(name)) return;

        // Bake the Y flip directly into the geometry
        obj.geometry.applyMatrix4(flipY);

        // Keep raycasting bounds correct after mutation
        if (typeof obj.geometry.computeBoundingBox === 'function') {
          obj.geometry.computeBoundingBox();
        }
        if (typeof obj.geometry.computeBoundingSphere === 'function') {
          obj.geometry.computeBoundingSphere();
        }
      });
    }

    // Process scale mode (flip X)
    for (const group of groupsToFlip) {
      const root = gizmoRoot[group] && gizmoRoot[group]['scale'];
      if (!root) continue;

      root.traverse((obj) => {
        if (!obj || !obj.geometry) return;
        const name = obj.name || '';
        if (!shouldFlipXByName(name)) return;

        // Bake the X flip directly into the geometry
        obj.geometry.applyMatrix4(flipX);

        // Keep raycasting bounds correct after mutation
        if (typeof obj.geometry.computeBoundingBox === 'function') {
          obj.geometry.computeBoundingBox();
        }
        if (typeof obj.geometry.computeBoundingSphere === 'function') {
          obj.geometry.computeBoundingSphere();
        }
      });
    }
  };

  const patchColorsOnTransformControlsGizmos = (
    controls: THREE_ADDONS.TransformControls
  ) => {
    const gizmoRoot = controls && (controls as any)._gizmo;
    if (!gizmoRoot) return;

    const colorMap = {
      x: 0xf53e63,
      y: 0xa4e507,
      z: 0x36a9f5,
      e: 0xffff00,
      xyz: 0xffffff,
      xyze: 0x787878,
      highlight: 0xeeeeee,
    };
    const modes = ['translate', 'rotate', 'scale'];
    const groups = ['gizmo', 'helper'];

    // Helper to determine which color to use based on handle name
    const getColorForHandle = (name) => {
      const nameLower = (name || '').toLowerCase();

      if (nameLower === 'xyze') return colorMap.xyze;
      if (nameLower === 'xyz') return colorMap.xyz;
      if (nameLower === 'e') return colorMap.e;

      // For plane handles (XY, YZ, XZ), use the color of the missing axis
      if (nameLower === 'xy') return colorMap.z;
      if (nameLower === 'yz') return colorMap.x;
      if (nameLower === 'xz') return colorMap.y;

      // Single axis handles
      if (nameLower === 'x' || nameLower.includes('x')) return colorMap.x;
      if (nameLower === 'y' || nameLower.includes('y')) return colorMap.y;
      if (nameLower === 'z' || nameLower.includes('z')) return colorMap.z;

      return null;
    };

    // Apply colors to all gizmo materials
    for (const mode of modes) {
      for (const group of groups) {
        const root = gizmoRoot[group] && gizmoRoot[group][mode];
        if (!root) continue;

        root.traverse((obj) => {
          if (!obj || !obj.material) return;

          const color = getColorForHandle(obj.name);
          if (color === null) return;

          // Update the material color and store it as the base color
          obj.material.color.setHex(color);
          obj.material._color = obj.material.color.clone();
          obj.material._opacity = obj.material.opacity;
        });
      }
    }

    // Patch the gizmo's updateMatrixWorld to use custom highlight color
    if (!gizmoRoot._originalUpdateMatrixWorld) {
      gizmoRoot._originalUpdateMatrixWorld =
        gizmoRoot.updateMatrixWorld.bind(gizmoRoot);
      gizmoRoot._customHighlightColor = colorMap.highlight;

      gizmoRoot.updateMatrixWorld = function (force) {
        // Call original update first
        this._originalUpdateMatrixWorld(force);

        // Override the highlight color if an axis is selected
        if (this.enabled && this.axis) {
          const modes = ['translate', 'rotate', 'scale'];
          const groups = ['gizmo', 'helper'];

          for (const mode of modes) {
            for (const group of groups) {
              const root = this[group] && this[group][mode];
              if (!root) continue;

              root.traverse((obj) => {
                if (!obj || !obj.material) return;

                // Check if this handle should be highlighted
                const shouldHighlight =
                  obj.name === this.axis ||
                  this.axis.split('').some((a) => obj.name === a);

                if (shouldHighlight) {
                  // Apply custom highlight color
                  obj.material.color.setHex(this._customHighlightColor);
                  obj.material.opacity = 1.0;
                }
              });
            }
          }
        }
      };
    } else {
      // Update the stored highlight color if already patched
      gizmoRoot._customHighlightColor = colorMap.highlight;
    }
  };

  function patchNegativeAxisHandlesOnTransformControlsGizmos(
    controls: THREE_ADDONS.TransformControls
  ) {
    const gizmo = (controls as any)._gizmo;
    if (!gizmo) return;

    // Helper function to remove specific children from gizmo groups
    function removeNegativeHandles(gizmoGroup, mode) {
      if (!gizmoGroup || !gizmoGroup.children) return;

      const toRemove: Array<THREE.Mesh> = [];
      const seenAxes = { X: [], Y: [], Z: [] };

      // First pass: catalog all children by axis
      gizmoGroup.children.forEach((child) => {
        if (child.name === 'X' || child.name === 'Y' || child.name === 'Z') {
          seenAxes[child.name].push(child);
        }
      });

      // Second pass: mark negative handles for removal
      Object.keys(seenAxes).forEach((axisName) => {
        const axisChildren = seenAxes[axisName];

        if (mode === 'translate' && axisChildren.length >= 2) {
          // In translate: [positive arrow at index 0, negative arrow at index 1, line at index 2]
          // Remove the negative arrow (index 1)
          toRemove.push(axisChildren[1]);
        } else if (mode === 'scale' && axisChildren.length >= 3) {
          // In scale: [negative cube at index 0, line at index 1, positive cube at index 2]
          // Remove the negative cube (index 2)
          toRemove.push(axisChildren[0]);
        }
      });

      // Remove marked children
      toRemove.forEach((child) => {
        gizmoGroup.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material && Array.isArray(child.material)) {
          child.material.forEach((material) => material.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      });
    }

    // Only process the visual gizmos, NOT the pickers (which handle interaction)
    if (gizmo.gizmo && gizmo.gizmo['translate']) {
      removeNegativeHandles(gizmo.gizmo['translate'], 'translate');
    }

    if (gizmo.gizmo && gizmo.gizmo['scale']) {
      removeNegativeHandles(gizmo.gizmo['scale'], 'scale');
    }

    // Keep the pickers intact for interaction - they're invisible anyway
  }

  /**
   * Remove the near-infinite white guide lines shown by the Three.js TransformControls
   * when an axis is hovered or dragged (helpers named X/Y/Z for translate/scale,
   * AXIS for rotate). They cross the whole scene, which is distracting -
   * especially when manipulating small objects.
   */
  function patchAxisGuideLinesOnTransformControlsGizmos(
    controls: THREE_ADDONS.TransformControls
  ) {
    const gizmo = (controls as any)._gizmo;
    if (!gizmo || !gizmo.helper) return;

    // Only the axis guide lines are removed: the other helpers (START/END/DELTA,
    // giving a discreet feedback of the movement while dragging) are kept.
    const guideLineNamesByMode = {
      translate: ['X', 'Y', 'Z'],
      rotate: ['AXIS'],
      scale: ['X', 'Y', 'Z'],
    };

    Object.keys(guideLineNamesByMode).forEach((mode) => {
      const helperGroup = gizmo.helper[mode];
      if (!helperGroup || !helperGroup.children) return;

      const guideLines = helperGroup.children.filter((child) =>
        guideLineNamesByMode[mode].includes(child.name)
      );

      guideLines.forEach((guideLine) => {
        helperGroup.remove(guideLine);
        // Geometries and materials are cloned per handle by TransformControls,
        // so they can safely be disposed.
        if (guideLine.geometry) guideLine.geometry.dispose();
        if (Array.isArray(guideLine.material)) {
          guideLine.material.forEach((material) => material.dispose());
        } else if (guideLine.material) {
          guideLine.material.dispose();
        }
      });
    });
  }

  const getSvgIconUrl = (game: RuntimeGame, resourceName: string) => {
    const resource = game.getResourceLoader().getResource(resourceName);
    if (!resource) return '';
    return game.getResourceLoader().getFullUrl(resource.file);
  };

  const LEFT_KEY = 37;
  const UP_KEY = 38;
  const RIGHT_KEY = 39;
  const DOWN_KEY = 40;
  const ALT_KEY = 18;
  const DEL_KEY = 46;
  const BACKSPACE_KEY = 8;
  const LEFT_ALT_KEY = gdjs.InputManager.getLocationAwareKeyCode(ALT_KEY, 1);
  const RIGHT_ALT_KEY = gdjs.InputManager.getLocationAwareKeyCode(ALT_KEY, 2);
  const SHIFT_KEY = 16;
  const LEFT_SHIFT_KEY = gdjs.InputManager.getLocationAwareKeyCode(
    SHIFT_KEY,
    1
  );
  const RIGHT_SHIFT_KEY = gdjs.InputManager.getLocationAwareKeyCode(
    SHIFT_KEY,
    2
  );
  const SPACE_KEY = 32;
  const CTRL_KEY = 17;
  const LEFT_CTRL_KEY = gdjs.InputManager.getLocationAwareKeyCode(CTRL_KEY, 1);
  const RIGHT_CTRL_KEY = gdjs.InputManager.getLocationAwareKeyCode(CTRL_KEY, 2);
  const LEFT_META_KEY = gdjs.InputManager.getLocationAwareKeyCode(91, 1);
  const RIGHT_META_KEY = gdjs.InputManager.getLocationAwareKeyCode(93, 2);
  const C_KEY = 67;
  const D_KEY = 68;
  const V_KEY = 86;
  const X_KEY = 88;
  const Y_KEY = 89;
  const Z_KEY = 90;
  const ESC_KEY = 27;
  const EQUAL_KEY = 187;
  const MINUS_KEY = 189;
  const ROTATION_SNAP_DEGREES = 45;

  /**
   * The key codes of the keys that can be used in a shortcut, by the name of
   * the key in the IDE shortcuts (the `code` of the keyboard events).
   */
  const shortcutKeyCodes: { [code: string]: integer } = {
    Tab: 9,
    Space: 32,
    Comma: 188,
    Equal: 187,
    Minus: 189,
    // The input manager stores the numpad keys with their location.
    NumpadAdd: gdjs.InputManager.getLocationAwareKeyCode(107, 3),
    NumpadSubtract: gdjs.InputManager.getLocationAwareKeyCode(109, 3),
  };
  for (let letterIndex = 0; letterIndex < 26; letterIndex++) {
    shortcutKeyCodes['Key' + String.fromCharCode(65 + letterIndex)] =
      65 + letterIndex;
  }
  for (let digit = 0; digit <= 9; digit++) {
    shortcutKeyCodes['Digit' + digit] = 48 + digit;
  }
  for (let functionKeyIndex = 1; functionKeyIndex <= 12; functionKeyIndex++) {
    shortcutKeyCodes['F' + functionKeyIndex] = 111 + functionKeyIndex;
  }

  /**
   * A shortcut parsed from the IDE format (for example "CmdOrCtrl+Shift+KeyW"):
   * the key code of the key and the modifiers that must be pressed with it.
   */
  type ParsedShortcut = {
    keyCode: integer;
    ctrlOrCmd: boolean;
    shift: boolean;
    alt: boolean;
  };

  const parseShortcut = (shortcutString: string): ParsedShortcut | null => {
    if (!shortcutString) return null;

    const parsedShortcut: ParsedShortcut = {
      keyCode: 0,
      ctrlOrCmd: false,
      shift: false,
      alt: false,
    };
    for (const shortcutPart of shortcutString.split('+')) {
      if (shortcutPart === 'CmdOrCtrl') parsedShortcut.ctrlOrCmd = true;
      else if (shortcutPart === 'Shift') parsedShortcut.shift = true;
      else if (shortcutPart === 'Alt') parsedShortcut.alt = true;
      else if (shortcutKeyCodes[shortcutPart] !== undefined)
        parsedShortcut.keyCode = shortcutKeyCodes[shortcutPart];
      else return null;
    }
    return parsedShortcut.keyCode ? parsedShortcut : null;
  };

  /**
   * The keyboard shortcuts of the in-game editor, sent by the IDE (which owns
   * their default values, see `DefaultShortcuts.js`) and customizable there.
   * The keys of the shortcuts are checked with the input manager of the game.
   */
  class InGameEditorShortcuts {
    private _parsedShortcuts: { [commandName: string]: ParsedShortcut } = {};

    /**
     * Set the shortcuts sent by the IDE. A command that is not listed, or
     * whose shortcut can't be parsed, has no shortcut.
     */
    update(shortcuts: { [commandName: string]: string }): void {
      this._parsedShortcuts = {};
      for (const commandName in shortcuts) {
        const parsedShortcut = parseShortcut(shortcuts[commandName]);
        if (parsedShortcut) this._parsedShortcuts[commandName] = parsedShortcut;
      }
    }

    private _areModifiersMatching(
      inputManager: gdjs.InputManager,
      parsedShortcut: ParsedShortcut,
      ignoreShift: boolean
    ): boolean {
      return (
        isControlOrCmdPressed(inputManager) === parsedShortcut.ctrlOrCmd &&
        isAltPressed(inputManager) === parsedShortcut.alt &&
        (ignoreShift || isShiftPressed(inputManager) === parsedShortcut.shift)
      );
    }

    /**
     * Check if the shortcut of a command is pressed (held down).
     * `ignoreShift` allows Shift to be used as an extra modifier (for example
     * to move the camera faster) without preventing the shortcut to match.
     */
    isPressed(
      inputManager: gdjs.InputManager,
      commandName: string,
      ignoreShift: boolean = false
    ): boolean {
      const parsedShortcut = this._parsedShortcuts[commandName];
      if (!parsedShortcut) return false;

      return (
        inputManager.isKeyPressed(parsedShortcut.keyCode) &&
        this._areModifiersMatching(inputManager, parsedShortcut, ignoreShift)
      );
    }

    /**
     * Check if the shortcut of a command was just pressed during this frame.
     */
    wasJustPressed(
      inputManager: gdjs.InputManager,
      commandName: string
    ): boolean {
      const parsedShortcut = this._parsedShortcuts[commandName];
      if (!parsedShortcut) return false;

      return (
        inputManager.wasKeyJustPressed(parsedShortcut.keyCode) &&
        this._areModifiersMatching(inputManager, parsedShortcut, false)
      );
    }

    /**
     * Check if a key, with the modifiers currently pressed, is the shortcut of
     * a command: such a key must not be forwarded to the IDE.
     */
    isShortcutKey(inputManager: gdjs.InputManager, keyCode: integer): boolean {
      for (const commandName in this._parsedShortcuts) {
        const parsedShortcut = this._parsedShortcuts[commandName];
        // Shift makes the camera move faster: it's not part of these shortcuts.
        const ignoreShift = moveCameraCommandNames.indexOf(commandName) !== -1;
        if (
          parsedShortcut.keyCode === keyCode &&
          this._areModifiersMatching(inputManager, parsedShortcut, ignoreShift)
        ) {
          return true;
        }
      }
      return false;
    }
  }

  const exceptionallyGetKeyCodeFromLocationAwareKeyCode = (
    locationAwareKeyCode: number
  ): number => {
    return locationAwareKeyCode % 1000;
  };

  const checkHasTouchScreen = (): boolean => {
    // First check if the device is mobile, as all mobile devices have a touchscreen
    // and some older browsers don't have support for `navigator.maxTouchPoints`
    if (gdjs.evtTools.common.isMobile()) {
      return true;
    }
    return !!navigator.maxTouchPoints && navigator.maxTouchPoints > 2;
  };

  // See same factors in `newIDE/app/src/Utils/ZoomUtils.js`.
  const zoomInFactor = Math.pow(2, (2 * 1) / 16);
  const zoomOutFactor = Math.pow(2, (-2 * 1) / 16);
  // See same limits in `newIDE/app/src/Utils/ZoomUtils.js`.
  const maxZoom2D = 128;
  const minZoom2D = 1 / 128;

  const instanceStateFlag = {
    selected: 1,
    locked: 2,
    hovered: 4,
  };
  const instanceWireframeColor = {
    [instanceStateFlag.hovered]: '#54daff',
    [instanceStateFlag.selected]: '#f2a63c',
    [instanceStateFlag.selected | instanceStateFlag.hovered]: '#ffd200',
    [instanceStateFlag.locked | instanceStateFlag.hovered]: '#b02715',
    [instanceStateFlag.locked | instanceStateFlag.selected]: '#b87f7f',
    [instanceStateFlag.locked |
    instanceStateFlag.selected |
    instanceStateFlag.hovered]: '#f51e02',
  };

  const editorCameraFov = 45;

  /** @category In-Game Editor */
  export type InGameEditorSettings = {
    theme: {
      iconButtonSelectedBackgroundColor: string;
      iconButtonSelectedColor: string;
      toolbarBackgroundColor: string;
      toolbarSeparatorColor: string;
      textColorPrimary: string;
    };
    /**
     * The shortcuts handled by the in-game editor, by command name, in the
     * format of the IDE shortcuts (for example "Shift+KeyW"). A command that
     * is not listed keeps its default shortcut, an empty string removes it.
     */
    shortcuts?: { [commandName: string]: string };
    isRealTime2DEditorEnabled: boolean;
  };

  const defaultInGameEditorSettings: InGameEditorSettings = {
    theme: {
      iconButtonSelectedBackgroundColor: 'black',
      iconButtonSelectedColor: 'black',
      toolbarBackgroundColor: 'black',
      toolbarSeparatorColor: 'black',
      textColorPrimary: 'black',
    },
    shortcuts: {},
    isRealTime2DEditorEnabled: false,
  };

  let hasWindowFocus = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', () => {
      hasWindowFocus = true;
    });
    window.addEventListener('blur', () => {
      hasWindowFocus = false;
    });
  }

  function isDefined<T>(value: T | null | undefined): value is NonNullable<T> {
    return value !== null && value !== undefined;
  }

  type Point3D = [float, float, float];

  type RuntimeObjectWith3D = RuntimeObject &
    Base3DHandler &
    Resizable &
    Scalable &
    Flippable & {
      getCenterZInScene(): float;
      getDrawableZ(): float;
    };

  const is3D = (object: gdjs.RuntimeObject): object is RuntimeObjectWith3D => {
    return gdjs.Base3DHandler.is3D(object);
  };

  interface TextSizeInterface {
    getWrappingWidth(): float;
    getRequestedHeight(): float;
    setWrapping(enable: boolean): void;
    isWrapping(): boolean;
  }

  const isTextObject = (
    object: gdjs.RuntimeObject
  ): object is gdjs.RuntimeObject & TextSizeInterface => {
    //@ts-ignore We are checking if the methods are present.
    return object.getWrappingWidth && object.getRequestedHeight;
  };

  type ScreenArea = {
    minX: float;
    minY: float;
    maxX: float;
    maxY: float;
  };

  type AABB3D = {
    min: Point3D;
    max: Point3D;
  };

  type SelectionRotation = {
    /** The rotation applied to the selection, in scene coordinates. */
    quaternion: THREE.Quaternion;
    /** The point, in scene coordinates, around which the objects are rotated. */
    pivot: Point3D;
  };

  type SelectionMovement3D = {
    translationX: float;
    translationY: float;
    translationZ: float;
    rotation: SelectionRotation | null;
    scaleX: float;
    scaleY: float;
    scaleZ: float;
  };

  /** A segment, in the scene coordinates, along which surfaces are searched. */
  export type InGameEditorRay = {
    from: Point3D;
    to: Point3D;
    /** An instance this ray goes through (in addition to the excluded ones). */
    excludedInstanceUuid?: string;
  };

  export type InGameEditorRaycastRequest = {
    rays: Array<InGameEditorRay>;
    /**
     * `3d` finds the meshes of 3D objects, `2d` the hitboxes of 2D objects
     * (only the X and Y of the rays are used).
     */
    mode: '3d' | '2d';
    /** The only objects that can be hit, or null for all of them. */
    includedObjectNames: Array<string> | null;
    excludedObjectNames: Array<string>;
    excludedInstanceUuids: Array<string>;
  };

  /** The first instance hit by a ray. */
  export type InGameEditorRaycastHit = {
    x: float;
    y: float;
    z: float;
    objectName: string;
    instanceUuid: string | null;
  };

  /** What the in-game editor shows (a scene, an external layout or a variant). */
  export type InGameEditorEditedLocation = {
    sceneName: string | null;
    externalLayoutName: string | null;
    eventsBasedObjectType: string | null;
    eventsBasedObjectVariantName: string | null;
  };

  const defaultEffectsData: EffectData[] = [
    {
      effectType: 'Scene3D::HemisphereLight',
      name: 'Default Light for in-game editor',
      doubleParameters: { elevation: 45, intensity: 1, rotation: 90 },
      stringParameters: {
        groundColor: '64;64;64',
        skyColor: '255;255;255',
        top: 'Z+',
      },
      booleanParameters: {},
    },
  ];

  // TODO: factor this?
  const isMacLike =
    typeof navigator !== 'undefined' &&
    navigator.platform.match(/(Mac|iPhone|iPod|iPad)/i)
      ? true
      : false;

  const isControlOrCmdPressed = (inputManager: gdjs.InputManager) => {
    // On macOS, meta key (Apple/Command key) acts as Control key on Windows/Linux.
    return (
      inputManager.isKeyPressed(LEFT_CTRL_KEY) ||
      inputManager.isKeyPressed(RIGHT_CTRL_KEY) ||
      inputManager.isKeyPressed(LEFT_META_KEY) ||
      inputManager.isKeyPressed(RIGHT_META_KEY)
    );
  };

  const isAltPressed = (inputManager: gdjs.InputManager) => {
    return (
      inputManager.isKeyPressed(LEFT_ALT_KEY) ||
      inputManager.isKeyPressed(RIGHT_ALT_KEY)
    );
  };

  const isShiftPressed = (inputManager: gdjs.InputManager) => {
    return (
      inputManager.isKeyPressed(LEFT_SHIFT_KEY) ||
      inputManager.isKeyPressed(RIGHT_SHIFT_KEY)
    );
  };

  const isControlPressedOnly = (inputManager: gdjs.InputManager) => {
    return (
      isControlOrCmdPressed(inputManager) &&
      !isShiftPressed(inputManager) &&
      !isAltPressed(inputManager)
    );
  };

  const isControlPlusShiftPressedOnly = (inputManager: gdjs.InputManager) => {
    return (
      isControlOrCmdPressed(inputManager) &&
      isShiftPressed(inputManager) &&
      !isAltPressed(inputManager)
    );
  };

  const isSpacePressed = (inputManager: gdjs.InputManager) =>
    inputManager.isKeyPressed(SPACE_KEY);

  const shouldDeleteSelection = (inputManager: gdjs.InputManager) => {
    return (
      inputManager.isKeyPressed(DEL_KEY) ||
      inputManager.isKeyPressed(BACKSPACE_KEY)
    );
  };

  const shouldScrollHorizontally = isAltPressed;

  const shouldZoom = (inputManager: gdjs.InputManager) => {
    // Browsers trigger a wheel event with ctrlKey or metaKey to true when the user
    // does a pinch gesture on a trackpad. If this is the case, we zoom.
    // see https://dev.to/danburzo/pinch-me-i-m-zooming-gestures-in-the-dom-a0e
    if (isControlOrCmdPressed(inputManager)) return true;
    if (isMacLike) {
      return isControlOrCmdPressed(inputManager);
    } else {
      return (
        !isControlOrCmdPressed(inputManager) &&
        !isAltPressed(inputManager) &&
        !isShiftPressed(inputManager)
      );
    }
  };

  const pressAndReleaseForClickDuration = 200;
  const timeBetweenClicksForDoubleClick = 400;

  /** Get the identifiers of the touches that are currently active, without the mouse. */
  const getCurrentTouchIdentifiers = (inputManager: gdjs.InputManager) => {
    return inputManager
      .getAllTouchIdentifiers()
      .slice()
      .filter((id) => id !== gdjs.InputManager.MOUSE_TOUCH_ID) // Exclude mouse touch
      .sort((a, b) => a - b); // Ensure stable order to help comparisons.
  };

  const maxDelayBetweenFingersOfAGestureInMs = 150;

  /** The left mouse button, or a finger, used by a tool rather than to move the view. */
  class CapturedLeftMouseButton {
    private _isMovingView = false;
    private _wasMovingView = false;
    private _firstTouchStartTime: number | null = null;

    update(inputManager: gdjs.InputManager): void {
      this._wasMovingView = this._isMovingView;
      const touchCount = getCurrentTouchIdentifiers(inputManager).length;
      if (touchCount >= 2 || isSpacePressed(inputManager)) {
        this._isMovingView = true;
      } else if (touchCount === 0 && !inputManager.isMouseButtonPressed(0)) {
        this._isMovingView = false;
      }
      if (touchCount === 0) {
        this._firstTouchStartTime = null;
      } else if (this._firstTouchStartTime === null) {
        this._firstTouchStartTime = Date.now();
      }
    }

    isPressed(inputManager: gdjs.InputManager): boolean {
      return (
        inputManager.isMouseButtonPressed(0) &&
        !this._isMovingView &&
        !this._canOtherFingersOfAGestureStillCome()
      );
    }

    isReleased(inputManager: gdjs.InputManager): boolean {
      return (
        inputManager.isMouseButtonReleased(0) &&
        !this._isMovingView &&
        !this._wasMovingView
      );
    }

    private _canOtherFingersOfAGestureStillCome(): boolean {
      return (
        this._firstTouchStartTime !== null &&
        Date.now() - this._firstTouchStartTime <
          maxDelayBetweenFingersOfAGestureInMs
      );
    }
  }

  const getTouchesCentroid = (inputManager: gdjs.InputManager) => {
    const ids = getCurrentTouchIdentifiers(inputManager);
    if (ids.length === 0) return { x: 0, y: 0 };
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < ids.length; i++) {
      sx += inputManager.getTouchX(ids[i]);
      sy += inputManager.getTouchY(ids[i]);
    }
    return { x: sx / ids.length, y: sy / ids.length };
  };

  const getTouchesDistance = (inputManager: gdjs.InputManager) => {
    const ids = getCurrentTouchIdentifiers(inputManager);
    if (ids.length === 0) return 0;
    return Math.hypot(
      inputManager.getTouchX(ids[0]) - inputManager.getTouchX(ids[1]),
      inputManager.getTouchY(ids[0]) - inputManager.getTouchY(ids[1])
    );
  };

  const areSameTouchesSet = (ids1: Array<integer>, ids2: Array<integer>) => {
    if (ids1.length !== ids2.length) return false;
    for (let i = 0; i < ids1.length; i++) {
      if (ids1[i] !== ids2[i]) return false;
    }
    return true;
  };

  const arrowKeys = [LEFT_KEY, RIGHT_KEY, UP_KEY, DOWN_KEY];
  const moveCameraCommandNames = [
    'IN_GAME_EDITOR_MOVE_CAMERA_FORWARD',
    'IN_GAME_EDITOR_MOVE_CAMERA_BACKWARD',
    'IN_GAME_EDITOR_MOVE_CAMERA_LEFT',
    'IN_GAME_EDITOR_MOVE_CAMERA_RIGHT',
    'IN_GAME_EDITOR_MOVE_CAMERA_UP',
    'IN_GAME_EDITOR_MOVE_CAMERA_DOWN',
  ];
  const shouldSwitchToFreeCamera = (
    inputManager: gdjs.InputManager,
    shortcuts: InGameEditorShortcuts
  ) =>
    (!isControlOrCmdPressed(inputManager) &&
      !isAltPressed(inputManager) &&
      !isShiftPressed(inputManager) &&
      arrowKeys.some((key) => inputManager.isKeyPressed(key))) ||
    moveCameraCommandNames.some((commandName) =>
      shortcuts.isPressed(inputManager, commandName, true)
    );

  const snap = (value: float, size: float, offset: float) =>
    size ? offset + size * Math.round((value - offset) / size) : value;

  /**
   * Return the scale ratio giving a size whose far edge (origin + size) is
   * on the grid after moving it by `sizeDelta`.
   * The size is kept at least one grid cell.
   *
   * The delta is additive (like the 2D editor resize handles) so that
   * small objects can be enlarged without dragging far away from the gizmo.
   */
  const getScaleSnappedOnGrid = (
    origin: float,
    initialSize: float,
    sizeDelta: float,
    cellSize: float,
    snapPosition: (position: float) => float
  ): float => {
    if (initialSize <= 0) return 1;
    const snappedEdge = snapPosition(origin + initialSize + sizeDelta);
    const snappedSize = Math.max(cellSize || 1, snappedEdge - origin);
    return snappedSize / initialSize;
  };

  class Selection {
    private _selectedObjects: Array<gdjs.RuntimeObject> = [];

    add(object: gdjs.RuntimeObject) {
      if (!this._selectedObjects.includes(object)) {
        this._selectedObjects.push(object);
      }
    }

    addAll(objects: RuntimeObject[]) {
      for (const object of objects) {
        this.add(object);
      }
    }

    remove(object: gdjs.RuntimeObject) {
      const index = this._selectedObjects.indexOf(object);
      if (index >= 0) {
        this._selectedObjects.splice(index, 1);
      }
    }

    clear() {
      this._selectedObjects = [];
    }

    toggle(object: gdjs.RuntimeObject) {
      const index = this._selectedObjects.indexOf(object);
      if (index < 0) {
        this._selectedObjects.push(object);
      } else {
        this._selectedObjects.splice(index, 1);
      }
    }

    getSelectedObjects() {
      return this._selectedObjects;
    }

    getLastSelectedObject(options?: {
      ignoreIf: (object: gdjs.RuntimeObject) => boolean;
    }): gdjs.RuntimeObject | null {
      if (options && options.ignoreIf) {
        for (let i = this._selectedObjects.length - 1; i >= 0; i--) {
          const object = this._selectedObjects[i];
          if (!options.ignoreIf(object)) {
            return object;
          }
        }
        return null;
      }

      return this._selectedObjects[this._selectedObjects.length - 1] || null;
    }

    getAABB(options?: {
      ignoreIf: (object: gdjs.RuntimeObject) => boolean;
    }): AABB3D | null {
      let aabb: AABB3D | null = null;
      for (const object of this._selectedObjects) {
        if (options && options.ignoreIf(object)) {
          continue;
        }
        const aabb2D: AABB3D = { min: [0, 0, 0], max: [0, 0, 0] };
        getInstanceAABB(object, aabb2D);
        const minZ = is3D(object) ? object.getUnrotatedAABBMinZ() : 0;
        const maxZ = is3D(object) ? object.getUnrotatedAABBMaxZ() : 0;
        if (aabb) {
          aabb.min[0] = Math.min(aabb.min[0], aabb2D.min[0]);
          aabb.min[1] = Math.min(aabb.min[1], aabb2D.min[1]);
          aabb.min[2] = Math.min(aabb.min[2], minZ);
          aabb.max[0] = Math.max(aabb.max[0], aabb2D.max[0]);
          aabb.max[1] = Math.max(aabb.max[1], aabb2D.max[1]);
          aabb.max[2] = Math.max(aabb.max[2], maxZ);
        } else {
          aabb = {
            min: [aabb2D.min[0], aabb2D.min[1], minZ],
            max: [aabb2D.max[0], aabb2D.max[1], maxZ],
          };
        }
      }
      return aabb;
    }
  }

  const isAABBInsidePolygon = (
    polygon: gdjs.Polygon,
    aabb: gdjs.AABB
  ): boolean =>
    gdjs.Polygon.isPointInside(polygon, aabb.min[0], aabb.min[1]) &&
    gdjs.Polygon.isPointInside(polygon, aabb.min[0], aabb.max[1]) &&
    gdjs.Polygon.isPointInside(polygon, aabb.max[0], aabb.max[1]) &&
    gdjs.Polygon.isPointInside(polygon, aabb.max[0], aabb.min[1]);

  /**
   * Return true if the specified position is inside object rotated bounding box.
   *
   * The position should be in "world" coordinates, i.e use gdjs.Layer.convertCoords
   * if you need to pass the mouse or a touch position that you get from gdjs.InputManager.
   */
  const insideObject = (
    object: gdjs.RuntimeObject,
    x: float,
    y: float
  ): boolean => {
    const centerX = object.getCenterXInScene();
    const centerY = object.getCenterYInScene();
    const minX = object.getDrawableX() - centerX;
    const minY = object.getDrawableY() - centerY;
    const maxX = minX + object.getWidth();
    const maxY = minY + object.getHeight();
    const radius =
      Math.max(Math.abs(minX), Math.abs(maxX)) +
      Math.max(Math.abs(minY), Math.abs(maxY));

    const deltaX = x - centerX;
    const deltaY = y - centerY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > radius) {
      return false;
    }
    const angle = gdjs.toRad(object.getAngle());
    const unrotatedX = deltaX * Math.cos(-angle) - deltaY * Math.sin(-angle);
    const unrotatedY = deltaX * Math.sin(-angle) + deltaY * Math.cos(-angle);
    return (
      minX <= unrotatedX &&
      unrotatedX <= maxX &&
      minY <= unrotatedY &&
      unrotatedY <= maxY
    );
  };

  /**
   * Return true if the cursor, or any touch, is on the object.
   *
   * @return true if the cursor, or any touch, is on the object.
   */
  const cursorOnObject = (object: gdjs.RuntimeObject): boolean => {
    const workingPoint: FloatPoint = [0, 0];
    const instanceContainer = object.getInstanceContainer();
    const inputManager = instanceContainer.getGame().getInputManager();
    const layer = instanceContainer.getLayer(object.layer);
    const mousePos = layer.convertCoords(
      inputManager.getCursorX(),
      inputManager.getCursorY(),
      0,
      workingPoint
    );
    if (insideObject(object, mousePos[0], mousePos[1])) {
      return true;
    }
    const touchIds = inputManager.getAllTouchIdentifiers();
    for (let i = 0; i < touchIds.length; ++i) {
      const touchPos = layer.convertCoords(
        inputManager.getTouchX(touchIds[i]),
        inputManager.getTouchY(touchIds[i]),
        0,
        workingPoint
      );
      if (insideObject(object, touchPos[0], touchPos[1])) {
        return true;
      }
    }
    return false;
  };

  /**
   * Workarounds for text objects.
   */
  class RuntimeObjectHelper {
    getObjectWidth(instance: gdjs.RuntimeObject): number {
      return isTextObject(instance) && instance.isWrapping()
        ? instance.getWrappingWidth() || instance.getWidth()
        : instance.getWidth();
    }

    getObjectHeight(instance: gdjs.RuntimeObject): number {
      return isTextObject(instance)
        ? instance.getRequestedHeight() || instance.getHeight()
        : instance.getHeight();
    }

    getObjectDrawableY(instance: gdjs.RuntimeObject): number {
      return isTextObject(instance) && instance.getHeight()
        ? ((instance.getDrawableY() - instance.getY()) / instance.getHeight()) *
            this.getObjectHeight(instance) +
            instance.getY()
        : instance.getDrawableY();
    }
  }
  const runtimeObjectHelper = new RuntimeObjectHelper();

  const getUnrotatedInstanceAABB = (
    instance: gdjs.RuntimeObject,
    unrotatedAABB: AABB3D
  ): AABB3D => {
    const minX = instance.getDrawableX();
    const minY = runtimeObjectHelper.getObjectDrawableY(instance);
    const maxX = minX + runtimeObjectHelper.getObjectWidth(instance);
    const maxY = minY + runtimeObjectHelper.getObjectHeight(instance);
    let minZ = 0;
    let maxZ = 0;
    if (is3D(instance)) {
      minZ = instance.getDrawableZ ? instance.getDrawableZ() : instance.getZ();
      maxZ = minZ + instance.getDepth();
    }
    unrotatedAABB.min[0] = minX;
    unrotatedAABB.min[1] = minY;
    unrotatedAABB.min[2] = minZ;
    unrotatedAABB.max[0] = maxX;
    unrotatedAABB.max[1] = maxY;
    unrotatedAABB.max[2] = maxZ;
    return unrotatedAABB;
  };

  const getInstanceAABB = (
    instance: gdjs.RuntimeObject,
    bounds: AABB3D
  ): AABB3D => {
    const angle = (instance.getAngle() * Math.PI) / 180;
    //@ts-ignore
    const isFlippedX = instance.isFlippedX && instance.isFlippedX();
    //@ts-ignore
    const isFlippedY = instance.isFlippedY && instance.isFlippedY();
    const unrotatedAABB = getUnrotatedInstanceAABB(instance, bounds);
    if (angle === 0 && !isFlippedX && !isFlippedY) {
      return unrotatedAABB;
    }

    // Compute the rotated rectangle of the instance, so we can then
    // compute the new, unrotated AABB out of it.

    const rotatedRectangle = new gdjs.Polygon();
    {
      const unrotatedLeft = unrotatedAABB.min[0];
      const unrotatedTop = unrotatedAABB.min[1];
      const unrotatedRight = unrotatedAABB.max[0];
      const unrotatedBottom = unrotatedAABB.max[1];

      rotatedRectangle.vertices.push([unrotatedLeft, unrotatedTop]);
      rotatedRectangle.vertices.push([unrotatedLeft, unrotatedBottom]);
      rotatedRectangle.vertices.push([unrotatedRight, unrotatedBottom]);
      rotatedRectangle.vertices.push([unrotatedRight, unrotatedTop]);

      let centerX = instance.getCenterXInScene();
      let centerY = instance.getCenterYInScene();
      rotatedRectangle.move(-centerX, -centerY);
      for (const vertex of rotatedRectangle.vertices) {
        if (isFlippedX) {
          vertex[0] = -vertex[0];
        }
        if (isFlippedY) {
          vertex[1] = -vertex[1];
        }
      }
      rotatedRectangle.rotate(angle);
      rotatedRectangle.move(centerX, centerY);
    }

    // Compute the new, unrotated AABB from the rotated rectangle of the instance.
    let left = Number.MAX_VALUE;
    let right = -Number.MAX_VALUE;
    let top = Number.MAX_VALUE;
    let bottom = -Number.MAX_VALUE;
    for (const vertex of rotatedRectangle.vertices) {
      left = Math.min(left, vertex[0]);
      right = Math.max(right, vertex[0]);
      top = Math.min(top, vertex[1]);
      bottom = Math.max(bottom, vertex[1]);
    }

    // Add the 3D coordinates, for which rotation is not considered
    // (but could be if we have a full 3D editor one day).
    bounds.min[0] = left;
    bounds.min[1] = top;
    bounds.max[0] = right;
    bounds.max[1] = bottom;
    return bounds;
  };

  class ObjectMover3D {
    private editor: InGameEditor;
    private _changeHappened = false;
    private startTime = 0;
    // Only used inside `move`, kept here to avoid allocations during a drag.
    private _temporaryRotatedCenterOffset = new THREE.Vector3();
    private _temporaryRotatedObjectEuler = new THREE.Euler(0, 0, 0, 'ZYX');
    private _temporaryRotatedObjectQuaternion = new THREE.Quaternion();

    constructor(editor: InGameEditor) {
      this.editor = editor;
    }

    _objectInitialPositions: Map<
      gdjs.RuntimeObject,
      {
        x: float;
        y: float;
        z: float;
        centerX: float;
        centerY: float;
        centerZ: float;
        rotationX: float;
        rotationY: float;
        angle: float;
        width: float;
        height: float;
        depth: float;
      }
    > = new Map();

    startMove() {
      this._changeHappened = false;
      this._objectInitialPositions.clear();
      this.startTime = Date.now();
    }

    endMove(): boolean {
      const changeHappened = this._changeHappened;
      this._objectInitialPositions.clear();
      this._changeHappened = false;
      return changeHappened;
    }

    move(
      selectedObjects: Array<gdjs.RuntimeObject>,
      movement: SelectionMovement3D
    ) {
      if (Date.now() - this.startTime < 150) {
        // Avoid miss-clicks gizmo dragging point to change object positions.
        return;
      }
      const rotation = movement.rotation;
      selectedObjects.forEach((object) => {
        if (this.editor.isInstanceLocked(object)) {
          return;
        }

        this._changeHappened =
          this._changeHappened ||
          movement.translationX !== 0 ||
          movement.translationY !== 0 ||
          movement.translationZ !== 0 ||
          !!rotation ||
          movement.scaleX !== 1 ||
          movement.scaleY !== 1 ||
          movement.scaleZ !== 1;

        let initialPosition = this._objectInitialPositions.get(object);
        if (!initialPosition) {
          initialPosition = is3D(object)
            ? {
                x: object.getX(),
                y: object.getY(),
                z: object.getZ(),
                centerX: object.getCenterXInScene(),
                centerY: object.getCenterYInScene(),
                centerZ: object.getCenterZInScene(),
                rotationX: object.getRotationX(),
                rotationY: object.getRotationY(),
                angle: object.getAngle(),
                width: object.getWidth(),
                height: object.getHeight(),
                depth: object.getDepth(),
              }
            : {
                x: object.getX(),
                y: object.getY(),
                z: 0,
                centerX: object.getCenterXInScene(),
                centerY: object.getCenterYInScene(),
                centerZ: 0,
                rotationX: 0,
                rotationY: 0,
                angle: object.getAngle(),
                width: object.getWidth(),
                height: object.getHeight(),
                depth: 0,
              };
          this._objectInitialPositions.set(object, initialPosition);
        }
        // TODO Remove this when we handle 2D instances controls
        if (!is3D(object)) {
          return;
        }
        let translationX = movement.translationX;
        let translationY = movement.translationY;
        let translationZ = movement.translationZ;
        let rotationX = initialPosition.rotationX;
        let rotationY = initialPosition.rotationY;
        let angle = initialPosition.angle;
        if (rotation) {
          // Like in the 2D editor, the selection rotates as a whole around its
          // center: the rotation is applied to each object orientation and
          // each object center is rotated around the pivot.
          const { quaternion, pivot } = rotation;
          const objectEuler = this._temporaryRotatedObjectEuler;
          const objectQuaternion = this._temporaryRotatedObjectQuaternion;
          objectEuler.set(
            gdjs.toRad(rotationX),
            gdjs.toRad(rotationY),
            gdjs.toRad(angle),
            'ZYX'
          );
          objectQuaternion.setFromEuler(objectEuler).premultiply(quaternion);
          objectEuler.setFromQuaternion(objectQuaternion, 'ZYX');
          rotationX = gdjs.toDegrees(objectEuler.x);
          rotationY = gdjs.toDegrees(objectEuler.y);
          angle = gdjs.toDegrees(objectEuler.z);

          const rotatedCenterOffset = this._temporaryRotatedCenterOffset;
          rotatedCenterOffset
            .set(
              initialPosition.centerX - pivot[0],
              initialPosition.centerY - pivot[1],
              initialPosition.centerZ - pivot[2]
            )
            .applyQuaternion(quaternion);
          translationX +=
            pivot[0] + rotatedCenterOffset.x - initialPosition.centerX;
          translationY +=
            pivot[1] + rotatedCenterOffset.y - initialPosition.centerY;
          translationZ +=
            pivot[2] + rotatedCenterOffset.z - initialPosition.centerZ;
        }
        object.setX(Math.round(initialPosition.x + translationX));
        object.setY(Math.round(initialPosition.y + translationY));
        object.setAngle(gdjs.evtTools.common.mod(Math.round(angle), 360));
        if (movement.scaleX !== 1) {
          object.setWidth(
            Math.round(initialPosition.width * Math.abs(movement.scaleX))
          );
        }
        if (movement.scaleY !== 1) {
          object.setHeight(
            Math.round(initialPosition.height * Math.abs(movement.scaleY))
          );
        }
        if (is3D(object)) {
          object.setZ(Math.round(initialPosition.z + translationZ));
          object.setRotationX(
            gdjs.evtTools.common.mod(Math.round(rotationX), 360)
          );
          object.setRotationY(
            gdjs.evtTools.common.mod(Math.round(rotationY), 360)
          );
          if (movement.scaleZ !== 1) {
            object.setDepth(
              Math.round(initialPosition.depth * Math.abs(movement.scaleZ))
            );
          }
        }
      });
    }
  }

  class ObjectMover2D {
    private editor: InGameEditor;
    private _changeHappened = false;
    private _unrotatedInstanceAABBs = new Map<gdjs.RuntimeObject, AABB3D>();
    private _instanceAABBs = new Map<gdjs.RuntimeObject, AABB3D>();
    private _instancePositions = new Map<gdjs.RuntimeObject, FloatPoint>();
    private _instanceAngles = new Map<gdjs.RuntimeObject, float>();

    constructor(editor: InGameEditor) {
      this.editor = editor;
    }

    startMove() {
      this._changeHappened = false;
      this._unrotatedInstanceAABBs.clear();
      this._instanceAABBs.clear();
      this._instancePositions.clear();
      this._instanceAngles.clear();
    }

    endMove(): boolean {
      const changeHappened = this._changeHappened;
      this._unrotatedInstanceAABBs.clear();
      this._instanceAABBs.clear();
      this._instancePositions.clear();
      this._instanceAngles.clear();
      this._changeHappened = false;
      return changeHappened;
    }

    translate(
      selectedObjects: Array<gdjs.RuntimeObject>,
      translationX: float,
      translationY: float
    ) {
      for (const selectedInstance of selectedObjects) {
        if (this.editor.isInstanceLocked(selectedInstance)) {
          continue;
        }
        this._changeHappened = true;
        const initialInstanceOriginPosition =
          this._getOrCreateInstanceOriginPosition(selectedInstance);
        const initialInstanceOriginX = initialInstanceOriginPosition[0];
        const initialInstanceOriginY = initialInstanceOriginPosition[1];

        const newX = initialInstanceOriginX + translationX;
        const newY = initialInstanceOriginY + translationY;

        selectedInstance.setX(Math.round(newX));
        selectedInstance.setY(Math.round(newY));
      }
    }

    rotate(
      selectedObjects: Array<gdjs.RuntimeObject>,
      rotationZ: float,
      fixedPointX: float,
      fixedPointY: float
    ) {
      for (const selectedInstance of selectedObjects) {
        if (this.editor.isInstanceLocked(selectedInstance)) {
          continue;
        }
        this._changeHappened = true;
        const initialAABB = this._getOrCreateInstanceAABB(selectedInstance);
        const initialCenterX = (initialAABB.min[0] + initialAABB.max[0]) / 2;
        const initialCenterY = (initialAABB.min[1] + initialAABB.max[1]) / 2;
        const initialAngle = this._getOrCreateInstanceAngle(selectedInstance);
        const initialInstanceOriginPosition =
          this._getOrCreateInstanceOriginPosition(selectedInstance);

        const inputManager = this.editor.getRuntimeGame().getInputManager();
        const shouldSnap = isShiftPressed(inputManager);
        let degreeAngle = rotationZ + initialAngle;
        if (shouldSnap) {
          degreeAngle = Math.round(degreeAngle / 15) * 15;
        }
        // We round the angle to the nearest degree when an instance is rotated in the editor.
        // This is to avoid having a lot of decimals in the angle of instances.
        // It does not prevent the user from having decimals, when editing the angle manually.
        const newAngle = Math.round(((degreeAngle % 360) + 360) % 360);
        selectedInstance.setAngle(newAngle);

        const rotationAngle = ((degreeAngle - initialAngle) * Math.PI) / 180;
        const cosa = Math.cos(-rotationAngle);
        const sina = Math.sin(-rotationAngle);
        const deltaX = initialCenterX - fixedPointX;
        const deltaY = initialCenterY - fixedPointY;
        // We also round the position to the nearest pixel after rotation.
        const newX = Math.round(
          fixedPointX +
            (initialInstanceOriginPosition[0] - initialCenterX) +
            cosa * deltaX +
            sina * deltaY
        );
        const newY = Math.round(
          fixedPointY +
            (initialInstanceOriginPosition[1] - initialCenterY) -
            sina * deltaX +
            cosa * deltaY
        );
        selectedInstance.setX(newX);
        selectedInstance.setY(newY);
      }
    }

    resize(
      selectedObjects: Array<gdjs.RuntimeObject>,
      scaleX: float,
      scaleY: float,
      scaleZ: float,
      fixedPointX: float,
      fixedPointY: float
    ) {
      const inputManager = this.editor.getRuntimeGame().getInputManager();
      const proportional = isShiftPressed(inputManager);
      const hasRotatedInstance = areAnyInstancesNotStraight(selectedObjects);

      for (const selectedInstance of selectedObjects) {
        if (this.editor.isInstanceLocked(selectedInstance)) {
          continue;
        }
        this._changeHappened = true;
        const initialUnrotatedInstanceAABB =
          this._getOrCreateUnrotatedInstanceAABB(selectedInstance);
        const initialUnrotatedInstanceWidth =
          initialUnrotatedInstanceAABB.max[0] -
          initialUnrotatedInstanceAABB.min[0];
        const initialUnrotatedInstanceHeight =
          initialUnrotatedInstanceAABB.max[1] -
          initialUnrotatedInstanceAABB.min[1];
        const initialUnrotatedInstanceDepth =
          initialUnrotatedInstanceAABB.max[2] -
          initialUnrotatedInstanceAABB.min[2];
        const initialUnrotatedInstanceCenterX =
          (initialUnrotatedInstanceAABB.max[0] +
            initialUnrotatedInstanceAABB.min[0]) /
          2;
        const initialUnrotatedInstanceCenterY =
          (initialUnrotatedInstanceAABB.max[1] +
            initialUnrotatedInstanceAABB.min[1]) /
          2;

        const initialInstanceOriginPosition =
          this._getOrCreateInstanceOriginPosition(selectedInstance);
        const initialInstanceOriginX = initialInstanceOriginPosition[0];
        const initialInstanceOriginY = initialInstanceOriginPosition[1];

        // Assume a size of 1 pixel to start the resizing
        // if the instance had a size of 0.
        const initialWidth = initialUnrotatedInstanceWidth || 1;
        const initialHeight = initialUnrotatedInstanceHeight || 1;
        const initialDepth = initialUnrotatedInstanceDepth || 1;

        // The position and size of an instance describe the shape
        // before the rotation is applied.
        // The calculus is like a 90° or 270° rotation of the basis around the scaling.
        // The AABB dimensions are the same in both cases and the AABB center
        // is stable by instance rotation. This allows to use the same formula
        // for both 90° or 270°.
        const angle = ((selectedInstance.getAngle() % 360) + 360) % 360;
        let newX = initialInstanceOriginX;
        let newY = initialInstanceOriginY;
        let newWidth = initialWidth;
        let newHeight = initialHeight;
        let newDepth = initialDepth;
        if (
          !proportional &&
          !hasRotatedInstance &&
          (angle === 90 || angle === 270)
        ) {
          newWidth = scaleY * initialWidth;
          newHeight = scaleX * initialHeight;
          newDepth = scaleZ * initialDepth;

          // These 4 variables are the positions and vector after the scaling.
          // It's easier to scale the instance center
          // because it's not affected by the instance rotation.
          const centerX =
            (initialUnrotatedInstanceCenterX - fixedPointX) * scaleX +
            fixedPointX;
          const centerY =
            (initialUnrotatedInstanceCenterY - fixedPointY) * scaleY +
            fixedPointY;
          // and then add the vector from the center to the origin.
          // It's the vector on the unrotated instance
          // and the scale was applied on the rotated one so it's switched.
          const centerToOriginX =
            scaleY * (initialInstanceOriginX - initialUnrotatedInstanceCenterX);
          const centerToOriginY =
            scaleX * (initialInstanceOriginY - initialUnrotatedInstanceCenterY);
          newX = centerX + centerToOriginX;
          newY = centerY + centerToOriginY;
        } else {
          newWidth = scaleX * initialWidth;
          newHeight = scaleY * initialHeight;
          newDepth = scaleZ * initialDepth;
          newX = (initialInstanceOriginX - fixedPointX) * scaleX + fixedPointX;
          newY = (initialInstanceOriginY - fixedPointY) * scaleY + fixedPointY;
        }

        // After resizing, we round the new positions and dimensions to the nearest pixel.
        // This is to avoid having a lot of decimals appearing, and it does not
        // prevent the user from modifying them manually in the inline fields.
        selectedInstance.setX(Math.round(newX));
        selectedInstance.setY(Math.round(newY));

        // Also round the size.
        if (isTextObject(selectedInstance)) {
          selectedInstance.setWrapping(true);
        }
        selectedInstance.setWidth(Math.round(newWidth));
        selectedInstance.setHeight(Math.round(newHeight));
        if (is3D(selectedInstance)) {
          selectedInstance.setDepth(Math.round(newDepth));
        }
      }
    }

    _getOrCreateUnrotatedInstanceAABB(instance: gdjs.RuntimeObject): AABB3D {
      const initialUnrotatedInstanceAABB =
        this._unrotatedInstanceAABBs.get(instance);
      if (initialUnrotatedInstanceAABB) return initialUnrotatedInstanceAABB;

      const unrotatedAABB: AABB3D = {
        min: [0, 0, 0],
        max: [0, 0, 0],
      };
      getUnrotatedInstanceAABB(instance, unrotatedAABB);
      this._unrotatedInstanceAABBs.set(instance, unrotatedAABB);
      return unrotatedAABB;
    }

    _getOrCreateInstanceAABB(instance: gdjs.RuntimeObject): AABB3D {
      const initialAABB = this._instanceAABBs.get(instance);
      if (initialAABB) return initialAABB;

      const aabb: AABB3D = {
        min: [0, 0, 0],
        max: [0, 0, 0],
      };
      getInstanceAABB(instance, aabb);
      this._instanceAABBs.set(instance, aabb);
      return aabb;
    }

    _getOrCreateInstanceOriginPosition(
      instance: gdjs.RuntimeObject
    ): FloatPoint {
      const initialPosition = this._instancePositions.get(instance);
      if (initialPosition) return initialPosition;

      const position: FloatPoint = [instance.getX(), instance.getY()];
      this._instancePositions.set(instance, position);
      return position;
    }

    _getOrCreateInstanceAngle(instance: gdjs.RuntimeObject): any {
      const initialAngle = this._instanceAngles.get(instance);
      if (initialAngle !== undefined) return initialAngle;

      const angle = instance.getAngle();
      this._instanceAngles.set(instance, angle);
      return angle;
    }
  }

  const getCameraForwardVector = (threeCamera: THREE.Camera) => {
    // Make sure camera's matrixWorld is up-to-date (usually is, but good practice).
    threeCamera.updateMatrixWorld();

    // threeCamera.matrixWorld is a 4x4. In Three.js, the columns correspond to:
    //   [ right.x,   up.x,    forwardNeg.x,  pos.x
    //     right.y,   up.y,    forwardNeg.y,  pos.y
    //     right.z,   up.z,    forwardNeg.z,  pos.z
    //     0,         0,       0,             1     ]
    //
    // By default, a Three.js camera looks down the -Z axis, so the "forward" axis
    // in the matrix is actually the negative Z column. We'll call it "forward" below.
    const elements = threeCamera.matrixWorld.elements;

    // Local forward axis in world space (note we take the negative of that column).
    const forward = new THREE.Vector3(-elements[8], elements[9], -elements[10]);

    // Normalize it, just in case (they should generally be unit vectors).
    forward.normalize();

    return { forward };
  };

  /**
   * An item of a toolbar shown by an extension (see `InGameEditor.showToolbar`).
   * @category In-Game Editor
   */
  export type InGameEditorToolbarItem =
    | {
        type: 'button';
        id: string;
        tooltip: string;
        /** An icon (for example the data URL of an SVG), drawn with the color of texts. */
        iconUrl?: string;
        /** A color shown instead of an icon, for example to choose a color. */
        color?: string;
        isActive?: boolean;
        onClick: () => void;
      }
    | {
        type: 'slider';
        id: string;
        tooltip: string;
        /** An icon shown before the slider, as a visual label. */
        iconUrl?: string;
        min: float;
        max: float;
        value: float;
        onChange: (value: float) => void;
      }
    | {
        type: 'color';
        id: string;
        tooltip: string;
        /** The chosen color, like "#ff8000". */
        value: string;
        onChange: (value: string) => void;
      }
    | { type: 'divider'; id: string };

  const supportedToolbarItemTypes: Array<string> = [
    'button',
    'slider',
    'color',
    'divider',
  ];

  /** @category In-Game Editor */
  export class InGameEditor {
    private _editorId: string = '';
    private _runtimeGame: RuntimeGame;
    private _currentScene: gdjs.RuntimeScene | null = null;
    /**
     * Must be set before `onCreated` is called on the edited instances to
     * allow objects and behaviors to check if their instance is directly in
     * the edited container.
     */
    private _editedInstanceContainer: gdjs.RuntimeInstanceContainer | null =
      null;
    private _editedInstanceDataList: InstanceData[] = [];
    private _editedLayerDataList: LayerData[] = [];
    /** Null while switching to another scene or variant. */
    private _editedLocation: InGameEditorEditedLocation | null = null;
    private _selectedLayerName: string = '';
    private _innerArea: AABB3D | null = null;
    private _hasTopVisibleLayerChanged = false;
    private _lastTopVisibleLayer: gdjs.RuntimeLayer | null = null;
    /**
     * The part of the game frame that is not covered by the editor panels,
     * in ratios of the game frame size.
     */
    private _visibleScreenArea: ScreenArea = {
      minX: 0,
      minY: 0,
      maxX: 1,
      maxY: 1,
    };
    private _threeInnerArea: THREE.Object3D | null = null;
    private _threeWindowMask: THREE.Object3D | null = null;
    private _unregisterContextLostListener: (() => void) | null = null;
    private _tempVector2d: THREE.Vector2 = new THREE.Vector2();
    private _raycaster: THREE.Raycaster = new THREE.Raycaster();
    private _segmentRaycaster: THREE.Raycaster = new THREE.Raycaster();

    private _isVisible = true;
    private _timeSinceLastInteraction = 0;
    private _isFirstFrame = true;

    private _editorCamera: EditorCamera;

    /** Keep track of the focus to know if the game was blurred since the last frame. */
    private _windowHadFocus = true;

    // The controls shown to manipulate the selection.
    private _selectionControls: SelectionControls;
    private _selectionControls2D: SelectionControls2D;
    private _selectionControls3D: SelectionControls3D;
    private _editorGrid: EditorGrid;
    private _screenPixelsLinesSnapper = new ScreenPixelsLinesSnapper();

    private _isTransformControlsHovered = false;

    private _selectionBox: THREE_ADDONS.SelectionBox | null = null;
    private _selectionBoxElement: HTMLDivElement;
    private _selectionBoxStartCursorX: float = 0;
    private _selectionBoxStartCursorY: float = 0;

    // The selected objects.
    _selection = new Selection();
    private _selectionBoxes: Map<RuntimeObject, ObjectSelectionBoxHelper> =
      new Map();
    // Markers displayed on instances that are hidden when the scene starts
    // (which stay visible in the editor).
    private _hiddenInstanceMarkers: Map<RuntimeObject, THREE.Sprite> =
      new Map();
    private _objectMover2D = new ObjectMover2D(this);
    private _objectMover3D = new ObjectMover3D(this);

    _leftCursorButtonWatcher = new CursorButtonWatcher(0);
    _rightCursorButtonWatcher = new CursorButtonWatcher(1);
    _middleCursorButtonWatcher = new CursorButtonWatcher(2);
    private _previousCursorX: float = 0;
    private _previousCursorY: float = 0;

    private _lastClickOnObjectUnderCursor: {
      object: gdjs.RuntimeObject | null;
      time: number;
    } = {
      object: null,
      time: 0,
    };

    _draggedNewObject: gdjs.RuntimeObject | null = null;

    private _instancesEditorSettings: InstancesEditorSettings | null = null;
    private _toolbar: Toolbar;
    private _cursorPositionStatus = new CursorPositionStatus();
    private _inGameEditorSettings: InGameEditorSettings;
    private _shortcuts: InGameEditorShortcuts = new InGameEditorShortcuts();
    private _isLeftMouseButtonCaptured = false;
    private _isCustomEditorCapturingInputs = false;
    private _capturedLeftMouseButton = new CapturedLeftMouseButton();
    private _requestedExtensionToolbars = new Map<
      string,
      Array<InGameEditorToolbarItem>
    >();
    private _extensionToolbars = new Map<string, ExtensionToolbar>();
    private _extensionToolbarsContainer: HTMLElement | null = null;
    private _isEditing2DCustomObject = false;
    private _isSelectionHidden = false;

    constructor(
      game: RuntimeGame,
      projectData: ProjectData,
      inGameEditorSettings: InGameEditorSettings | null
    ) {
      this._runtimeGame = game;
      this._editorCamera = new EditorCamera(this);
      this._editorGrid = new EditorGrid(this);
      this._selectionControls2D = new SelectionControls2D(
        this,
        this._objectMover2D
      );
      this._selectionControls3D = new SelectionControls3D(
        this,
        this._objectMover3D
      );
      this._selectionControls = this._selectionControls2D;

      this._selectionBoxElement = document.createElement('div');
      this._selectionBoxElement.style.position = 'fixed';
      this._selectionBoxElement.style.backgroundColor = '#f2a63c44';
      this._selectionBoxElement.style.border = '1px solid #f2a63c';

      this._inGameEditorSettings =
        inGameEditorSettings || defaultInGameEditorSettings;

      this._toolbar = new Toolbar({
        getTransformControlsMode: () =>
          this._selectionControls.getTransformControlsMode(),
        setTransformControlsMode: (mode: 'translate' | 'rotate' | 'scale') =>
          this._selectionControls.setTransformControlsMode(mode),
        focusOnSelection: () => this._focusOnSelection(),
        switchToFreeCamera: () => this._getEditorCamera().switchToFreeCamera(),
        switchToOrbitCamera: () =>
          this._getEditorCamera().switchToOrbitAroundZ0(4000),
        isFreeCamera: () => this._getEditorCamera().isFreeCamera(),
        getSvgIconUrl: (iconName: string) => getSvgIconUrl(game, iconName),
        hasSelectionControlsShown: () => !!this._selectionControls.isShown(),
        getEditorMode: () => this.getEditorMode(),
      });

      this._applyInGameEditorSettings();
      this.onProjectDataChange(projectData);

      // Uncomment to get access to the runtime game from the console and do
      // testing.
      // window.globalRuntimeGameForTesting = game;
    }

    private _setupWebGLContextLostListener(): void {
      const canvas = this._runtimeGame.getRenderer().getCanvas();
      if (!canvas) return;

      const handleContextLost = (event: Event) => {
        console.warn('WebGL context lost, notifying the editor...');

        // Prevent to restore the context, and prefer to let the editor handle this
        // to restart from a clean state.
        event.preventDefault();

        const debuggerClient = this._runtimeGame._debuggerClient;
        if (debuggerClient) {
          debuggerClient.sendGraphicsContextLost();
        }
      };

      canvas.addEventListener('webglcontextlost', handleContextLost);
      canvas.addEventListener('contextlost', handleContextLost);
      this._unregisterContextLostListener = () => {
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('contextlost', handleContextLost);
      };
    }

    dispose(): void {
      if (this._unregisterContextLostListener) {
        this._unregisterContextLostListener();
        this._unregisterContextLostListener = null;
      }
      this._renderExtensionToolbars(null);
    }

    /**
     * The keyboard shortcuts of the in-game editor, as customized in the IDE.
     */
    getShortcuts(): InGameEditorShortcuts {
      return this._shortcuts;
    }

    setCursorIcon(cursorName: string) {
      const canvas = this._runtimeGame.getRenderer().getCanvas();
      if (canvas) {
        canvas.style.cursor = cursorName || 'default';
      }
    }

    private _applyInGameEditorSettings() {
      this._shortcuts.update(this._inGameEditorSettings.shortcuts || {});

      if (typeof document === 'undefined') return;

      const rootElement = document.documentElement;
      if (!rootElement) return;

      rootElement.style.setProperty(
        '--in-game-editor-theme-icon-button-selected-background-color',
        this._inGameEditorSettings.theme.iconButtonSelectedBackgroundColor
      );
      rootElement.style.setProperty(
        '--in-game-editor-theme-icon-button-selected-color',
        this._inGameEditorSettings.theme.iconButtonSelectedColor
      );
      rootElement.style.setProperty(
        '--in-game-editor-theme-toolbar-background-color',
        this._inGameEditorSettings.theme.toolbarBackgroundColor
      );
      rootElement.style.setProperty(
        '--in-game-editor-theme-toolbar-separator-color',
        this._inGameEditorSettings.theme.toolbarSeparatorColor
      );
      rootElement.style.setProperty(
        '--in-game-editor-theme-text-color-primary',
        this._inGameEditorSettings.theme.textColorPrimary
      );
    }

    setInGameEditorSettings(inGameEditorSettings: InGameEditorSettings) {
      this._inGameEditorSettings = {
        ...this._inGameEditorSettings,
        ...inGameEditorSettings,
      };
      this._applyInGameEditorSettings();
      // The mode depends on whether the real-time 2D editor is enabled.
      this.applyInstancesEditorSettings();
    }

    getRuntimeGame() {
      return this._runtimeGame;
    }

    onProjectDataChange(projectData: ProjectData): void {
      this.setEffectsHiddenInEditor(
        !!projectData.properties.areEffectsHiddenInEditor
      );
    }

    onLayersDataChange(
      layersData: Array<LayerData>,
      areEffectsHiddenInEditor: boolean
    ): void {
      for (const layerData of layersData) {
        // Camera controls don't work in orthographic.
        if (layerData.cameraType === 'orthographic') {
          layerData.cameraType = 'perspective';
        }
        layerData.camera3DFieldOfView = editorCameraFov;
        // Force 2D and 3D objects to be visible on any layer.
        layerData.renderingType = '2d+3d';
        if (areEffectsHiddenInEditor) {
          if (layerData.effects !== defaultEffectsData) {
            layerData._hiddenEffects = layerData.effects;
            layerData.effects = defaultEffectsData;
          }
        } else {
          if (layerData._hiddenEffects) {
            layerData.effects = layerData._hiddenEffects;
          }
        }
      }
    }

    /**
     * Modify the layer data accordingly.
     * `gdjs.HotReloader.hotReloadRuntimeSceneLayers` must be run for the
     * changes to be applied.
     */
    setEffectsHiddenInEditor(areEffectsHiddenInEditor: boolean) {
      const projectData = this._runtimeGame.getGameData();
      projectData.properties.areEffectsHiddenInEditor =
        areEffectsHiddenInEditor;
      for (const layoutData of projectData.layouts) {
        this.onLayersDataChange(layoutData.layers, areEffectsHiddenInEditor);
      }
    }

    areEffectsHidden(): boolean {
      return !!this._runtimeGame.getGameData().properties
        .areEffectsHiddenInEditor;
    }

    getEditorId(): string {
      return this._editorId;
    }

    getEditedInstanceDataList(): InstanceData[] {
      return this._editedInstanceDataList;
    }

    getEditedLayerDataList(): LayerData[] {
      return this._editedLayerDataList;
    }

    getEditedInstanceContainer(): gdjs.RuntimeInstanceContainer | null {
      return this._editedInstanceContainer;
    }

    getCurrentScene(): gdjs.RuntimeScene | null {
      return this._currentScene;
    }

    /**
     * Return the layer to be used for camera calculus.
     * @see getEditorLayer
     */
    _getCameraLayer(layerName: string): gdjs.RuntimeLayer | null {
      // When the edited container is a custom object,
      // only a base layer exists and `getLayer` falls back on it.
      return this._currentScene ? this._currentScene.getLayer(layerName) : null;
    }

    /**
     * Return the layer which contains the objects.
     * @see _getCameraLayer
     */
    getEditorLayer(layerName: string): gdjs.RuntimeLayer | null {
      return this._editedInstanceContainer
        ? this._editedInstanceContainer.getLayer(layerName)
        : null;
    }

    getTopVisibleLayer(): gdjs.RuntimeLayer | null {
      const currentScene = this._currentScene;
      if (!currentScene) {
        return null;
      }
      for (
        let index = currentScene._orderedLayers.length - 1;
        index >= 0;
        index--
      ) {
        const layer = currentScene._orderedLayers[index];
        if (layer.isVisible()) {
          return layer;
        }
      }
      // This won't happen because the editor always keeps 1 layer visible.
      return null;
    }

    /**
     * Called by the RuntimeGame when the game resolution is changed.
     * Useful to notify scene and layers that resolution is changed, as they
     * might be caching it.
     */
    onGameResolutionResized() {
      if (!this._currentScene) {
        return;
      }
      this._currentScene.onGameResolutionResized();
    }

    /**
     * Unload the edited scene. Its objects must not be used once the resources
     * they display are unloaded: until a scene is loaded again, the editor
     * keeps showing the last rendered frame.
     */
    unloadCurrentScene() {
      if (this._currentScene) {
        this._currentScene.unloadScene();
        this._currentScene = null;
      }
      this._editedInstanceContainer = null;
      // Clear any reference to `RuntimeObject` from the unloaded scene.
      this._selectionBoxes.clear();
      this._hiddenInstanceMarkers.clear();
      this._selectionControls.remove();
      this._draggedNewObject = null;
    }

    async switchToSceneOrVariant(
      editorId: string | null,
      sceneName: string | null,
      externalLayoutName: string | null,
      eventsBasedObjectType: string | null,
      eventsBasedObjectVariantName: string | null,
      editorCameraState: EditorCameraState | null
    ) {
      this.unloadCurrentScene();
      this._editedLocation = null;
      // The 3D scene is rebuilt and the inner area marker is lost in the process.
      this._threeInnerArea = null;
      this._innerArea = null;
      this._isEditing2DCustomObject = false;
      this._threeWindowMask = null;
      const previousEditorId = this._editorId;
      const previousSelectedLayerName = this._selectedLayerName;
      this._selectedLayerName = '';
      const selectedObjectIds = this._selection
        .getSelectedObjects()
        .map((object) => object.persistentUuid)
        .filter(Boolean) as Array<string>;

      let editedLayerDataList: Array<LayerData> = [];
      let editedInstanceDataList: Array<InstanceData> = [];
      let editionSettings: InstancesEditorSettings | null = null;
      if (eventsBasedObjectType) {
        const eventsBasedObjectVariantData =
          this._runtimeGame.getEventsBasedObjectVariantData(
            eventsBasedObjectType,
            eventsBasedObjectVariantName || ''
          );
        if (eventsBasedObjectVariantData) {
          editedLayerDataList = eventsBasedObjectVariantData.layers;
          editedInstanceDataList = eventsBasedObjectVariantData.instances;
          await this._runtimeGame._resourcesLoader.loadResources(
            eventsBasedObjectVariantData.usedResources.map(
              (resource) => resource.name
            ),
            () => {}
          );
          // It sets the eventsBasedObjectVariantData._initialInnerArea.
          const sceneAndCustomObject = this._createSceneWithCustomObject(
            eventsBasedObjectType,
            eventsBasedObjectVariantName || ''
          );
          editionSettings = eventsBasedObjectVariantData.editionSettings;
          this._innerArea = eventsBasedObjectVariantData._initialInnerArea;
          if (sceneAndCustomObject) {
            const { scene, customObjectInstanceContainer } =
              sceneAndCustomObject;
            this._currentScene = scene;
            if (
              this._innerArea &&
              !is3D(customObjectInstanceContainer.getOwner())
            ) {
              this._isEditing2DCustomObject = true;
              this._innerArea.max[2] = 0;
              this._innerArea.min[2] = 0;
            }
          }
        } else {
          console.warn(
            `Couldn't find any variant named "${eventsBasedObjectVariantName || ''}" for ${eventsBasedObjectType}`
          );
        }
      } else if (sceneName) {
        await this._runtimeGame.loadFirstAssetsAndStartBackgroundLoading(
          sceneName,
          () => {}
        );
        // Load the new one
        const sceneAndExtensionsData =
          this._runtimeGame.getSceneAndExtensionsData(sceneName);
        const newScene = new gdjs.RuntimeScene(this._runtimeGame);
        this._editedInstanceContainer = newScene;
        newScene.loadFromScene(sceneAndExtensionsData, {
          skipCreatingInstances: !!externalLayoutName,
        });

        // Optionally create the objects from an external layout.
        if (externalLayoutName) {
          const externalLayoutData =
            this._runtimeGame.getExternalLayoutData(externalLayoutName);
          if (externalLayoutData) {
            newScene.createObjectsFrom(
              externalLayoutData.instances,
              0,
              0,
              0,
              /*trackByPersistentUuid=*/
              true
            );
            editionSettings = externalLayoutData.editionSettings;
          }
        } else {
          editionSettings = sceneAndExtensionsData!.sceneData.uiSettings;
        }
        this._currentScene = newScene;
        if (sceneAndExtensionsData) {
          editedLayerDataList = sceneAndExtensionsData.sceneData.layers;
        }
        if (externalLayoutName) {
          const externalLayoutData =
            this._runtimeGame.getExternalLayoutData(externalLayoutName);
          if (externalLayoutData) {
            editedInstanceDataList = externalLayoutData.instances;
          }
        } else {
          const sceneAndExtensionsData =
            this._runtimeGame.getSceneAndExtensionsData(sceneName);
          if (sceneAndExtensionsData) {
            editedInstanceDataList = sceneAndExtensionsData.sceneData.instances;
          }
        }
      } else {
        console.warn('eventsBasedObjectType or sceneName must be set.');
      }
      this._editedInstanceDataList = editedInstanceDataList;
      this._editedLayerDataList = editedLayerDataList;
      this._editedLocation = {
        sceneName: eventsBasedObjectType ? null : sceneName,
        externalLayoutName: eventsBasedObjectType ? null : externalLayoutName,
        eventsBasedObjectType,
        eventsBasedObjectVariantName: eventsBasedObjectType
          ? eventsBasedObjectVariantName || ''
          : null,
      };
      this._editorId = editorId || '';
      if (editorCameraState) {
        this.restoreCameraState(editorCameraState);
      } else {
        // A guess of the visible area, not stored: the editor sends the real
        // one while the scene is loading.
        this._zoomToInnerArea(
          {
            minX: 0.15,
            minY: 0.15,
            maxX: 0.85,
            maxY: 0.85,
          },
          true
        );
      }
      if (editionSettings) {
        this.setInstancesEditorSettings(editionSettings);
      }

      // Update initialRuntimeGameStatus so that a hard reload
      // will come back to the same state, and so that we can check later
      // if the game is already on the state that is being requested.
      this._runtimeGame.getAdditionalOptions().initialRuntimeGameStatus = {
        isPaused: this._runtimeGame.isPaused(),
        isInGameEdition: this._runtimeGame.isInGameEdition(),
        sceneName: sceneName,
        injectedExternalLayoutName: externalLayoutName,
        skipCreatingInstancesFromScene: !!externalLayoutName,
        eventsBasedObjectType,
        eventsBasedObjectVariantName,
        editorId,
      };

      // Try to keep object selection in case the same scene is reloaded.
      this.setSelectedObjects(selectedObjectIds);
      if (
        this._editorId === previousEditorId &&
        this._editedInstanceContainer &&
        this._editedInstanceContainer.hasLayer(previousSelectedLayerName)
      ) {
        this._selectedLayerName = previousSelectedLayerName;
      }
      this._isFirstFrame = true;
    }

    private _createSceneWithCustomObject(
      eventsBasedObjectType: string,
      eventsBasedObjectVariantName: string
    ): {
      scene: gdjs.RuntimeScene;
      customObjectInstanceContainer: gdjs.CustomRuntimeObjectInstanceContainer;
    } | null {
      const eventsBasedObjectData = this._runtimeGame.getEventsBasedObjectData(
        eventsBasedObjectType
      );
      if (!eventsBasedObjectData) {
        logger.error(
          `A CustomRuntimeObject was open in editor referring to an non existing events based object data with type "${eventsBasedObjectType}".`
        );
        return null;
      }

      const variantData = this.getRuntimeGame().getEventsBasedObjectVariantData(
        eventsBasedObjectType,
        eventsBasedObjectVariantName
      );
      if (!variantData) {
        return null;
      }
      const variantInstances = variantData.instances;
      // Create the custom object without its child-instances to set
      // _editedInstanceContainer before onCreated is called on these child-instances.
      variantData.instances = [];
      const scene = new gdjs.RuntimeScene(this._runtimeGame);
      scene.loadFromScene({
        sceneData: {
          variables: [],
          instances: [
            {
              angle: 0,
              customSize: false,
              height: 0,
              layer: '',
              name: 'Object',
              persistentUuid: '12345678-1234-1234-1234-123456789abc',
              width: 0,
              x: 0,
              y: 0,
              zOrder: 1,
              numberProperties: [],
              stringProperties: [],
              initialVariables: [],
              locked: false,
            },
          ],
          objects: [
            {
              name: 'Object',
              type: eventsBasedObjectType,
              //@ts-ignore
              variant: eventsBasedObjectVariantName,
              isFakeObjectForVariantEditor: true,
              content: {},
              variables: [],
              // Add all capabilities just in case events need them.
              behaviors: [
                {
                  name: 'Animation',
                  type: 'AnimatableCapability::AnimatableBehavior',
                },
                { name: 'Effect', type: 'EffectCapability::EffectBehavior' },
                {
                  name: 'Flippable',
                  type: 'FlippableCapability::FlippableBehavior',
                },
                {
                  name: 'Object3D',
                  type: 'Scene3D::Base3DBehavior',
                },
                {
                  name: 'Opacity',
                  type: 'OpacityCapability::OpacityBehavior',
                },
                {
                  name: 'Resizable',
                  type: 'ResizableCapability::ResizableBehavior',
                },
                {
                  name: 'Scale',
                  type: 'ScalableCapability::ScalableBehavior',
                },
                {
                  name: 'Text',
                  type: 'TextContainerCapability::TextContainerBehavior',
                },
              ],
              effects: [],
            },
          ],
          layers: [
            {
              ambientLightColorB: 200,
              ambientLightColorG: 200,
              ambientLightColorR: 200,
              camera3DFarPlaneDistance: 10000,
              camera3DFieldOfView: 45,
              camera3DNearPlaneDistance: 3,
              followBaseLayerCamera: false,
              isLightingLayer: false,
              name: '',
              renderingType: '2d+3d',
              visibility: true,
              cameras: [
                {
                  defaultSize: true,
                  defaultViewport: true,
                  height: 0,
                  viewportBottom: 1,
                  viewportLeft: 0,
                  viewportRight: 1,
                  viewportTop: 0,
                  width: 0,
                },
              ],
              effects: [
                {
                  effectType: 'Scene3D::HemisphereLight',
                  name: '3D Light',
                  doubleParameters: {
                    elevation: 45,
                    intensity: 1,
                    rotation: 90,
                  },
                  stringParameters: {
                    groundColor: '64;64;64',
                    skyColor: '255;255;255',
                    top: 'Z+',
                  },
                  booleanParameters: {},
                },
              ],
            },
          ],
          r: 32,
          v: 32,
          b: 32,
          mangledName: 'FakeSceneForCustomObject',
          name: eventsBasedObjectData.name,
          stopSoundsOnStartup: true,
          title: '',
          behaviorsSharedData: [
            {
              name: 'Text',
              type: 'TextContainerCapability::TextContainerBehavior',
            },
          ],
          usedResources: [],
        },
        usedExtensionsWithVariablesData:
          this._runtimeGame.getGameData().eventsFunctionsExtensions,
      });
      // Revert the temporary changes on the variant.
      variantData.instances = variantInstances;

      const objects = scene.getObjects('Object');
      const object = objects ? objects[0] : null;
      if (!object) {
        return null;
      }
      const customObject = object as gdjs.CustomRuntimeObject;
      if (!customObject._instanceContainer) {
        return null;
      }
      this._editedInstanceContainer = customObject._instanceContainer;
      customObject._instanceContainer.createObjectsFrom(
        variantInstances,
        0,
        0,
        0,
        true
      );
      return {
        scene,
        customObjectInstanceContainer: customObject._instanceContainer,
      };
    }

    updateInnerArea(
      areaMinX: float,
      areaMinY: float,
      areaMinZ: float,
      areaMaxX: float,
      areaMaxY: float,
      areaMaxZ: float
    ) {
      if (!this._innerArea) {
        return;
      }
      // This only works because `this._innerArea` is the same instance as the
      // one used by custom object instances.
      this._innerArea.min[0] = areaMinX;
      this._innerArea.min[1] = areaMinY;
      this._innerArea.min[2] = areaMinZ;
      this._innerArea.max[0] = areaMaxX;
      this._innerArea.max[1] = areaMaxY;
      this._innerArea.max[2] = areaMaxZ;
      if (this._isEditing2DCustomObject) {
        this._innerArea.max[2] = 0;
        this._innerArea.min[2] = 0;
      }
    }

    setSelectedLayerName(layerName: string): void {
      this._selectedLayerName = layerName;
    }

    setInstancesEditorSettings(
      instancesEditorSettings: InstancesEditorSettings
    ) {
      this._instancesEditorSettings = instancesEditorSettings;
      this.applyInstancesEditorSettings();
    }

    getEditorMode(): '2d-editor' | '3d-editor' {
      // Without the real-time 2D editor, the IDE uses its own 2D editor, and
      // this one is only used in 3D, whatever the mode saved in the scene.
      if (!this._inGameEditorSettings.isRealTime2DEditorEnabled) {
        return '3d-editor';
      }
      return this._instancesEditorSettings
        ? this._instancesEditorSettings.editorMode || '2d-editor'
        : '2d-editor';
    }

    updateInstancesEditorSettings(
      instancesEditorSettings: InstancesEditorSettings
    ) {
      if (this._instancesEditorSettings) {
        Object.assign(this._instancesEditorSettings, instancesEditorSettings);
      } else {
        this._instancesEditorSettings = instancesEditorSettings;
      }
      this.applyInstancesEditorSettings();
    }

    private applyInstancesEditorSettings() {
      if (!this._instancesEditorSettings) {
        return;
      }
      // Compatibility with GD <= 5.6.286
      if (!this._instancesEditorSettings.editorMode) {
        this._instancesEditorSettings.editorMode =
          this._instancesEditorSettings.gameEditorMode === 'embedded-game'
            ? '3d-editor'
            : '2d-editor';
      }
      // end of compatibility code
      // Selection boxes are drawn differently in 2D and 3D: they are created
      // again at the next frame for the current mode.
      this._removeSelectionBoxes();
      if (this.getEditorMode() === '3d-editor') {
        this._selectionControls2D.remove();
        this._selectionControls = this._selectionControls3D;
      } else {
        this._selectionControls3D.remove();
        this._selectionControls = this._selectionControls2D;
      }
      this._editorGrid.setVisible(false);
      this._editorGrid.setSettings(this._instancesEditorSettings);
      // Avoid the grid to disapear 1 frame at hot-reloading.
      // The selection control is not updated the 1st frame in the editor main
      // loop which makes the 2D grid flash hidden.
      // Search the following comment for further explanations:
      // Custom objects only update their position at the end of the frame
      if (this.getEditorMode() === '2d-editor') {
        // Update the camera position to setup the grid correctly
        this._editorCamera.step();
        this._selectionControls2D.updateGrid();
      }
    }

    getEditorGrid(): EditorGrid {
      return this._editorGrid;
    }

    private _getTempVector2d(x: float, y: float): THREE.Vector2 {
      this._tempVector2d.x = x;
      this._tempVector2d.y = y;
      return this._tempVector2d;
    }

    zoomToInitialPosition(visibleScreenArea: {
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    }) {
      this.setVisibleScreenArea(visibleScreenArea);
      this._zoomToInnerArea(visibleScreenArea);
    }

    private _zoomToInnerArea(
      visibleScreenArea: ScreenArea,
      shouldApplyToAllEditorMode = false
    ) {
      if (this._innerArea) {
        this.zoomToFitArea(
          {
            minX: this._innerArea.min[0],
            minY: this._innerArea.min[1],
            minZ: this._innerArea.min[2],
            maxX: this._innerArea.max[0],
            maxY: this._innerArea.max[1],
            maxZ: this._innerArea.max[2],
          },
          visibleScreenArea,
          0.1,
          shouldApplyToAllEditorMode
        );
      } else {
        this.zoomToFitArea(
          {
            minX: 0,
            minY: 0,
            minZ: 0,
            maxX: this._runtimeGame.getOriginalWidth(),
            maxY: this._runtimeGame.getOriginalHeight(),
            maxZ: 0,
          },
          visibleScreenArea,
          0.1,
          shouldApplyToAllEditorMode
        );
      }
    }

    zoomToFitContent(visibleScreenArea: {
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    }) {
      this.setVisibleScreenArea(visibleScreenArea);
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      this.zoomToFitObjects(
        editedInstanceContainer.getAdhocListOfAllInstances(),
        visibleScreenArea,
        0.01
      );
    }

    zoomToFitSelection(visibleScreenArea: {
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    }) {
      this.setVisibleScreenArea(visibleScreenArea);
      this.zoomToFitObjects(
        this._selection.getSelectedObjects(),
        visibleScreenArea,
        0.2
      );
    }

    zoomToFitObjects(
      objects: Array<RuntimeObject>,
      visibleScreenArea: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      },
      margin: float
    ) {
      this._getEditorCamera().zoomToFitObjects(
        objects,
        visibleScreenArea,
        margin
      );
    }

    zoomToFitArea(
      sceneArea: {
        minX: number;
        minY: number;
        minZ: number;
        maxX: number;
        maxY: number;
        maxZ: number;
      },
      visibleScreenArea: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      },
      margin: float,
      shouldApplyToAllEditorMode = false
    ) {
      if (!this._currentScene) return;
      this._getEditorCamera().zoomToFitArea(
        sceneArea,
        visibleScreenArea,
        margin,
        shouldApplyToAllEditorMode
      );
      this._getEditorCamera().switchToFreeCamera();
    }

    zoomBy(zoomFactor: float) {
      if (!this._currentScene) return;
      this._getEditorCamera().zoomBy(zoomFactor);
    }

    setZoom(zoom: float) {
      if (!this._currentScene) return;
      this._getEditorCamera().setTopDownAndZoom(zoom);
    }

    getSelectionAABB(options?: {
      ignoreIf: (object: gdjs.RuntimeObject) => boolean;
    }): AABB3D | null {
      return this._selection.getAABB(options);
    }

    getSelectedObjects(): ReadonlyArray<gdjs.RuntimeObject> {
      return this._selection.getSelectedObjects();
    }

    getLastSelectedObject(options?: {
      ignoreIf: (object: gdjs.RuntimeObject) => boolean;
    }): gdjs.RuntimeObject | null {
      return this._selection.getLastSelectedObject(options);
    }

    /**
     * Let a tool from an extension (for example, a terrain brush) use the left
     * mouse button during the next frame: clicks and drags won't select,
     * box-select or move instances. Camera controls and shortcuts still work.
     *
     * Call it at every frame while the tool is used (for example from a
     * callback registered with `gdjs.registerInGameEditorPostStepCallback`).
     */
    captureInputsForCustomEditor(): void {
      this._isCustomEditorCapturingInputs = true;
      this.captureLeftMouseButton();
    }

    /**
     * Let a tool from an extension (for example, a terrain brush) use the left
     * mouse button during the next frame: clicks and drags won't select,
     * box-select or move instances. Camera controls and shortcuts still work.
     *
     * Call it at every frame while the tool is used (for example from a
     * callback registered with `gdjs.registerInGameEditorPostStepCallback`).
     */
    captureLeftMouseButton(): void {
      this._isLeftMouseButtonCaptured = true;
    }

    isLeftMouseButtonCaptured(): boolean {
      return this._isLeftMouseButtonCaptured;
    }

    /**
     * Check if the left mouse button, or a finger, is pressed for the tool that
     * captured it with `captureLeftMouseButton`, and not to move the view.
     */
    isCapturedLeftMouseButtonPressed(): boolean {
      return this._capturedLeftMouseButton.isPressed(
        this._runtimeGame.getInputManager()
      );
    }

    /**
     * Check if the left mouse button was just released, unless it was used to
     * move the view (Space + drag, two fingers).
     */
    isCapturedLeftMouseButtonReleased(): boolean {
      return this._capturedLeftMouseButton.isReleased(
        this._runtimeGame.getInputManager()
      );
    }

    /**
     * Show a toolbar for a tool of an extension, below the editor toolbar and
     * looking like it, during the next frame: call it at every frame while
     * it must be shown.
     *
     * Items can be created again at every frame from the state of the tool:
     * elements are only created again when the types or ids of the items
     * change, and events call the functions of the latest items.
     */
    showToolbar(
      toolbarId: string,
      items: Array<InGameEditorToolbarItem>
    ): void {
      this._requestedExtensionToolbars.set(toolbarId, items);
    }

    /**
     * Check if toolbars shown with `showToolbar` can have items of a type, for
     * extensions working with older versions too (for example, showing
     * buttons for a few colors when there is no color picker).
     */
    isToolbarItemTypeSupported(type: string): boolean {
      return supportedToolbarItemTypes.includes(type);
    }

    private _renderExtensionToolbars(parent: HTMLElement | null): void {
      for (const [toolbarId, toolbar] of this._extensionToolbars) {
        if (!parent || !this._requestedExtensionToolbars.has(toolbarId)) {
          toolbar.remove();
          this._extensionToolbars.delete(toolbarId);
        }
      }
      if (!parent || this._requestedExtensionToolbars.size === 0) {
        if (this._extensionToolbarsContainer) {
          this._extensionToolbarsContainer.remove();
        }
      } else {
        let toolbarsContainer = this._extensionToolbarsContainer;
        if (!toolbarsContainer) {
          toolbarsContainer = document.createElement('div');
          toolbarsContainer.className =
            'InGameEditor-Extension-Toolbars-Container';
          this._extensionToolbarsContainer = toolbarsContainer;
        }
        if (toolbarsContainer.parentElement !== parent) {
          parent.appendChild(toolbarsContainer);
        }
        let toolbarIndex = 0;
        for (const [toolbarId, items] of this._requestedExtensionToolbars) {
          let toolbar = this._extensionToolbars.get(toolbarId);
          if (!toolbar) {
            toolbar = new ExtensionToolbar(
              () => {
                this._timeSinceLastInteraction = 0;
              },
              (error) =>
                this._runtimeGame.reportInGameEditorExtensionError(error, {
                  phase: 'toolbar',
                })
            );
            this._extensionToolbars.set(toolbarId, toolbar);
          }
          toolbar.render(toolbarsContainer, items, toolbarIndex++);
        }
      }
      this._requestedExtensionToolbars.clear();
    }

    /**
     * Save new values for properties of an object, for example data authored
     * with a tool from an extension. The object is then hot-reloaded, like
     * after any change in the properties panel (so objects must ignore values
     * they already have).
     * @param objectName The name of an object of the edited scene (or a
     * global object).
     * @param properties The new values, by property name, written like in
     * object properties (for example, "1" or "0" for booleans).
     */
    updateObjectProperties(
      objectName: string,
      properties: { [propertyName: string]: string }
    ): void {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendObjectPropertiesChanges(objectName, properties);
    }

    setSelectedObjects(persistentUuids: Array<string>) {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      const persistentUuidsSet = new Set<string>(persistentUuids);
      const selectedObjectsMap = new Map<string, gdjs.RuntimeObject>();
      for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
        if (
          object.persistentUuid &&
          persistentUuidsSet.has(object.persistentUuid)
        ) {
          // We can't add the object to the selection directly because they
          // would be out of order.
          selectedObjectsMap.set(object.persistentUuid, object);
        }
      }
      this._selection.clear();
      for (const instanceUuid of persistentUuids) {
        const object = selectedObjectsMap.get(instanceUuid);
        if (object) {
          this._selection.add(object);
        }
      }
      // Send back default instances sizes.
      this._sendSelectionUpdate({ isSendingBackSelectionForDefaultSize: true });
    }

    centerViewOnLastSelectedInstance() {
      if (!this._currentScene) return;

      const object = this._selection.getLastSelectedObject();
      if (!object) {
        return;
      }

      this._getEditorCamera().centerViewOnObject(object);
    }

    setVisibleScreenArea(visibleScreenArea: ScreenArea) {
      this._visibleScreenArea = visibleScreenArea;

      // Toolbars are centered in this area. They are rendered in the DOM
      // element container, so they inherit these properties from it.
      const domElementContainer = this._runtimeGame
        .getRenderer()
        .getDomElementContainer();
      if (!domElementContainer) return;
      domElementContainer.style.setProperty(
        '--in-game-editor-visible-area-left',
        visibleScreenArea.minX * 100 + '%'
      );
      domElementContainer.style.setProperty(
        '--in-game-editor-visible-area-right',
        (1 - visibleScreenArea.maxX) * 100 + '%'
      );
      domElementContainer.style.setProperty(
        '--in-game-editor-visible-area-top',
        visibleScreenArea.minY * 100 + '%'
      );
      domElementContainer.style.setProperty(
        '--in-game-editor-visible-area-bottom',
        (1 - visibleScreenArea.maxY) * 100 + '%'
      );
    }

    private _focusOnSelection() {
      const selectedObjects = this._selection.getSelectedObjects();
      if (selectedObjects.length === 0) {
        return;
      }
      this._getEditorCamera().frameObjectsInScreenArea(
        selectedObjects,
        this._visibleScreenArea,
        0.1
      );
    }

    private _handleCameraMovement() {
      const inputManager = this._runtimeGame.getInputManager();
      const currentScene = this._currentScene;
      if (!currentScene) return;

      const selectedObject = this._selection.getLastSelectedObject();
      if (
        selectedObject &&
        this._shortcuts.isPressed(
          inputManager,
          'IN_GAME_EDITOR_FOCUS_ON_SELECTION'
        )
      ) {
        this._focusOnSelection();
      }

      if (
        !this._getEditorCamera().isFreeCamera() &&
        shouldSwitchToFreeCamera(inputManager, this._shortcuts)
      ) {
        this._getEditorCamera().switchToFreeCamera();
      }

      this._getEditorCamera().step();

      const layerNames = [];
      currentScene.getAllLayerNames(layerNames);
      layerNames.forEach((layerName) => {
        const layer = currentScene.getLayer(layerName);

        this._getEditorCamera().updateCamera(currentScene, layer);
      });
    }

    moveSelectionUnderCursor() {
      if (!this._currentScene) return;

      const cursor = this._getCursorIn3D(this._selection.getSelectedObjects());
      if (!cursor) {
        return;
      }
      const [cursorX, cursorY, cursorZ] = cursor;

      let minX = Number.MAX_VALUE;
      let minY = Number.MAX_VALUE;
      let minZ = Number.MAX_VALUE;
      let maxX = Number.MIN_VALUE;
      let maxY = Number.MIN_VALUE;
      for (const object of this._selection.getSelectedObjects()) {
        minX = Math.min(minX, object.getAABBLeft());
        minY = Math.min(minY, object.getAABBTop());
        if (is3D(object)) {
          minZ = Math.min(minZ, object.getUnrotatedAABBMinZ());
        }
        maxX = Math.max(maxX, object.getAABBRight());
        maxY = Math.max(maxY, object.getAABBBottom());
      }
      const deltaX = cursorX - (maxX + minX) / 2;
      const deltaY = cursorY - (maxY + minY) / 2;
      const deltaZ = cursorZ - minZ;
      for (const object of this._selection.getSelectedObjects()) {
        object.setX(object.getX() + deltaX);
        object.setY(object.getY() + deltaY);
        if (is3D(object)) {
          object.setZ(object.getZ() + deltaZ);
        }
      }
      this._sendSelectionUpdate({ hasSelectedObjectBeenModified: true });
    }

    _duplicateSelectedObjects(
      objectUnderCursor: gdjs.RuntimeObject | null = null
    ): gdjs.RuntimeObject | null {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return null;
      let newObjectUnderCursor: gdjs.RuntimeObject | null = null;
      const addedObjects: Array<gdjs.RuntimeObject> = [];
      const addedObjectsSourceInstances = new Map<
        gdjs.RuntimeObject,
        InstanceData
      >();
      for (const selectedObject of this._selection.getSelectedObjects()) {
        const newObject = editedInstanceContainer.createObject(
          selectedObject.getName()
        );
        if (!newObject) return null;
        newObject.persistentUuid = gdjs.makeUuid();
        // Copy what is not read from the object (flipping, opacity, animation, variables...).
        const sourceInstance = this._getInstanceData(
          selectedObject.persistentUuid
        );
        if (sourceInstance) {
          newObject.extraInitializationFromInitialInstance(sourceInstance);
          gdjs.RuntimeObject.applyInGameEditorMinimumOpacity(newObject);
          addedObjectsSourceInstances.set(newObject, sourceInstance);
        }
        newObject.setLayer(selectedObject.getLayer());
        newObject.setZOrder(selectedObject.getZOrder());
        newObject.setX(selectedObject.getX());
        newObject.setY(selectedObject.getY());
        newObject.setAngle(selectedObject.getAngle());
        if (isTextObject(newObject) && isTextObject(selectedObject)) {
          newObject.setWrapping(selectedObject.isWrapping());
        }
        newObject.setWidth(runtimeObjectHelper.getObjectWidth(selectedObject));
        newObject.setHeight(
          runtimeObjectHelper.getObjectHeight(selectedObject)
        );
        if (is3D(newObject) && is3D(selectedObject)) {
          newObject.setZ(selectedObject.getZ());
          newObject.setRotationX(selectedObject.getRotationX());
          newObject.setRotationY(selectedObject.getRotationY());
          newObject.setDepth(selectedObject.getDepth());
        }
        addedObjects.push(newObject);
        if (selectedObject === objectUnderCursor) {
          newObjectUnderCursor = newObject;
        }
      }
      this._selection.clear();
      this._selection.addAll(addedObjects);
      this._sendSelectionUpdate({
        addedObjects,
        addedObjectsSourceInstances,
      });
      return newObjectUnderCursor;
    }

    private _updateSelectionBox() {
      const inputManager = this._runtimeGame.getInputManager();
      const runtimeGame = this._runtimeGame;
      const threeRenderer = runtimeGame.getRenderer().getThreeRenderer();
      if (!threeRenderer) return;
      const currentScene = this._currentScene;
      if (!currentScene) return;
      const editedInstanceContainer = this._editedInstanceContainer;
      if (!editedInstanceContainer) return;
      const cameraLayer = this._getCameraLayer('');
      if (!cameraLayer) return;

      const runtimeLayerRender = cameraLayer.getRenderer();
      const threeCamera = runtimeLayerRender.getThreeCamera();
      const threeScene = runtimeLayerRender.getThreeScene();
      if (!threeCamera || !threeScene) return;

      const cursorX = inputManager.getCursorX();
      const cursorY = inputManager.getCursorY();

      const touchIds = getCurrentTouchIdentifiers(inputManager);
      const hasMultipleTouches = touchIds.length >= 2;

      // The button is released on the frame the rectangle ends,
      // so it must not abort the rectangle before it selects the objects.
      const canSelectionBoxBeUsed =
        !this._isLeftMouseButtonCaptured &&
        !this._selectionControls.shouldDragSelectedObject() &&
        !isSpacePressed(inputManager) &&
        !hasMultipleTouches;
      if (
        !canSelectionBoxBeUsed ||
        this._draggedNewObject ||
        inputManager.wasKeyJustPressed(ESC_KEY)
      ) {
        this._abortSelectionBox();
      }
      if (inputManager.isMouseButtonPressed(0) && canSelectionBoxBeUsed) {
        if (
          !this._leftCursorButtonWatcher.isMouseButtonJustPressed() &&
          this._selectionBox
        ) {
          this._selectionBox.endPoint.set(
            this._getNormalizedScreenX(cursorX),
            this._getNormalizedScreenY(cursorY),
            0.5
          );
          const minX = Math.min(this._selectionBoxStartCursorX, cursorX);
          const minY = Math.min(this._selectionBoxStartCursorY, cursorY);
          const maxX = Math.max(this._selectionBoxStartCursorX, cursorX);
          const maxY = Math.max(this._selectionBoxStartCursorY, cursorY);
          this._selectionBoxElement.style.left = minX + 'px';
          this._selectionBoxElement.style.top = minY + 'px';
          this._selectionBoxElement.style.width = maxX - minX + 'px';
          this._selectionBoxElement.style.height = maxY - minY + 'px';
        } else {
          this._selectionBox = new THREE_ADDONS.SelectionBox(
            threeCamera,
            threeScene
          );
          this._selectionBox.startPoint.set(
            this._getNormalizedScreenX(cursorX),
            this._getNormalizedScreenY(cursorY),
            0.5
          );
          const domElementContainer = runtimeGame
            .getRenderer()
            .getDomElementContainer();
          if (domElementContainer) {
            this._selectionBoxElement.style.left = cursorX + 'px';
            this._selectionBoxElement.style.top = cursorY + 'px';
            this._selectionBoxElement.style.width = '0px';
            this._selectionBoxElement.style.height = '0px';
            domElementContainer.appendChild(this._selectionBoxElement);
          }
          this._selectionBoxStartCursorX = cursorX;
          this._selectionBoxStartCursorY = cursorY;
        }
      }
      if (
        (inputManager.isMouseButtonReleased(0) ||
          this._selectionControls.hasActuallyMoved()) &&
        this._selectionBox
      ) {
        if (
          !this._selectionBox.endPoint.equals(this._selectionBox.startPoint) &&
          !this._selectionControls.hasActuallyMoved() &&
          !hasMultipleTouches
        ) {
          // Selection rectangle ended.

          const objects = new Set<gdjs.RuntimeObject>();
          // TODO Cut the selection box part that is over the horizon.
          const projectedSelectionBox: gdjs.Polygon = new gdjs.Polygon();
          projectedSelectionBox.vertices.push(
            this._getProjectedPoint(
              this._getUnormalizedScreenPoint([
                this._selectionBox.startPoint.x,
                this._selectionBox.startPoint.y,
              ])
            ) as FloatPoint,
            this._getProjectedPoint(
              this._getUnormalizedScreenPoint([
                this._selectionBox.startPoint.x,
                this._selectionBox.endPoint.y,
              ])
            ) as FloatPoint,
            this._getProjectedPoint(
              this._getUnormalizedScreenPoint([
                this._selectionBox.endPoint.x,
                this._selectionBox.endPoint.y,
              ])
            ) as FloatPoint,
            this._getProjectedPoint(
              this._getUnormalizedScreenPoint([
                this._selectionBox.endPoint.x,
                this._selectionBox.startPoint.y,
              ])
            ) as FloatPoint
          );
          if (!projectedSelectionBox.vertices.every(Boolean)) {
            this._abortSelectionBox();
            return;
          }
          for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
            if (
              !is3D(object) &&
              isAABBInsidePolygon(projectedSelectionBox, object.getAABB())
            ) {
              objects.add(object);
            }
          }
          for (const selectThreeObject of this._selectionBox.select()) {
            // TODO Select the object if all its meshes are inside the rectangle
            // instead of if any is.
            const object = this._getObject3D(selectThreeObject);
            if (object) {
              objects.add(object);
            }
          }
          if (!isShiftPressed(inputManager)) {
            this._selection.clear();
          }
          for (const object of objects) {
            const layer = this.getEditorLayer(object.getLayer());
            if (
              layer &&
              layer.isVisible() &&
              !layer._initialLayerData.isLocked &&
              !this.isInstanceSealed(object)
            ) {
              this._selection.add(object);
            }
          }
          this._sendSelectionUpdate();
        } else {
          // Selection rectangle was discarded.
        }
        this._abortSelectionBox();
      }
    }

    private _abortSelectionBox() {
      if (!this._selectionBox) {
        return;
      }
      this._selectionBox = null;
      const domElementContainer = this._runtimeGame
        .getRenderer()
        .getDomElementContainer();
      if (domElementContainer) {
        domElementContainer.removeChild(this._selectionBoxElement);
      }
    }

    private _handleSelection({
      objectUnderCursor,
    }: {
      objectUnderCursor: gdjs.RuntimeObject | null;
    }) {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      const inputManager = this._runtimeGame.getInputManager();

      if (shouldDeleteSelection(inputManager)) {
        const removedObjects = this._getDeletableSelectedObjects();
        if (removedObjects.length > 0) {
          removedObjects.forEach((object) => {
            object.deleteFromScene();
            this._selection.remove(object);
          });
          this._sendSelectionUpdate({
            removedObjects,
          });
        }
      }

      // Keep the selection during a drag, so that the move is applied.
      if (
        inputManager.wasKeyJustPressed(ESC_KEY) &&
        !this._isCustomEditorCapturingInputs &&
        !inputManager.isMouseButtonPressed(0)
      ) {
        this._selection.clear();
        this._sendSelectionUpdate();
      }

      // The drop-down menu applies to the selection: a right click on a
      // selected object keeps it.
      const isRightClickOnSelection =
        this._isRightClick() &&
        !!objectUnderCursor &&
        this._selection.getSelectedObjects().includes(objectUnderCursor);

      // Left click: select the object under the cursor.
      if (
        !this._isLeftMouseButtonCaptured &&
        !this._isTransformControlsHovered &&
        !isRightClickOnSelection &&
        ((inputManager.isMouseButtonReleased(0) &&
          this._leftCursorButtonWatcher.hasCursorStayedStillWhilePressed({
            toleranceRadius: 10,
          })) ||
          // Update selection before openning drop-down menu
          this._isRightClick())
      ) {
        if (!isShiftPressed(inputManager)) {
          this._selection.clear();
        }
        let objectToEdit: gdjs.RuntimeObject | null = null;
        if (objectUnderCursor) {
          if (this._isInstanceSelectable(objectUnderCursor)) {
            this._selection.toggle(objectUnderCursor);
          }

          if (
            this._lastClickOnObjectUnderCursor.object === objectUnderCursor &&
            Date.now() - this._lastClickOnObjectUnderCursor.time <
              timeBetweenClicksForDoubleClick
          ) {
            // Double click on the same object: edit the object.
            objectToEdit = objectUnderCursor;

            this._lastClickOnObjectUnderCursor = {
              object: null,
              time: 0,
            };
          } else {
            this._lastClickOnObjectUnderCursor = {
              object: objectUnderCursor,
              time: Date.now(),
            };
          }
        }
        this._sendSelectionUpdate({
          objectToEdit,
        });
      }
    }

    /**
     * Display a crossed-eye marker on every instance that is hidden when the
     * scene starts: those instances stay visible in the editor (so they can
     * be seen and manipulated), and the marker is what tells them apart.
     */
    private _updateHiddenInstanceMarkers() {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      const stillHiddenObjects = new Set<RuntimeObject>();
      if (editedInstanceContainer) {
        for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
          if (!object.persistentUuid) continue;
          const instanceData = this._getInstanceData(object.persistentUuid);
          if (!instanceData || !instanceData.hidden) continue;

          const objectLayer = this.getEditorLayer(object.getLayer());
          const threeGroup =
            objectLayer && objectLayer.getRenderer().getThreeGroup();
          if (!threeGroup) continue;

          let marker = this._hiddenInstanceMarkers.get(object);
          if (!marker) {
            marker = makeHiddenInstanceMarker(this._runtimeGame);
            this._hiddenInstanceMarkers.set(object, marker);
          }
          // Also handles the object having changed of layer.
          if (marker.parent !== threeGroup) {
            threeGroup.add(marker);
          }
          const width = object.getWidth();
          const height = object.getHeight();
          const depth = is3D(object) ? object.getDepth() : 0;
          const boundingRadius =
            Math.sqrt(width * width + height * height + depth * depth) / 2;

          // The marker size follows the size of the object (so it never
          // dwarfs a small object seen from afar, and stays legible on a big
          // object seen from close), within absolute limits.
          let markerSize = Math.min(Math.max(boundingRadius * 0.4, 16), 128);

          // Start from the true center of the object (the world can be
          // navigated from any angle in 3D)...
          marker.position.set(
            object.getCenterXInScene(),
            object.getCenterYInScene(),
            is3D(object) ? object.getZ() + object.getDepth() / 2 : 0
          );
          // ...then move the marker towards the camera, just out of the
          // object's bounding sphere: on screen it stays at the center of the
          // object, but the object can't occlude its own marker - while
          // other objects in front of it properly do (the marker is
          // depth-tested).
          const threeCamera = objectLayer.getRenderer().getThreeCamera();
          if (threeCamera) {
            const cameraLocalPosition = threeGroup.worldToLocal(
              threeCamera.getWorldPosition(temporaryVector3)
            );
            const towardsCamera = cameraLocalPosition.sub(marker.position);
            const cameraDistance = towardsCamera.length();
            if (cameraDistance > 0) {
              // Don't go past the camera if it's inside the bounding sphere.
              const offset = Math.min(
                boundingRadius * 1.05,
                cameraDistance * 0.9
              );
              marker.position.addScaledVector(
                towardsCamera.multiplyScalar(1 / cameraDistance),
                offset
              );

              // When the camera gets close to a (big) object, the marker
              // would take a lot of space on screen: cap its size to a
              // fraction of the viewport height.
              if (threeCamera instanceof THREE.PerspectiveCamera) {
                const markerCameraDistance = Math.max(
                  cameraDistance - offset,
                  1
                );
                const viewportWorldHeightAtMarker =
                  2 *
                  markerCameraDistance *
                  Math.tan(THREE.MathUtils.degToRad(threeCamera.fov / 2));
                markerSize = Math.min(
                  markerSize,
                  viewportWorldHeightAtMarker * 0.05
                );
              }
            }
          }
          marker.scale.set(markerSize, markerSize, 1);
          stillHiddenObjects.add(object);
        }
      }

      this._hiddenInstanceMarkers.forEach((marker, object) => {
        if (!stillHiddenObjects.has(object)) {
          marker.removeFromParent();
          this._hiddenInstanceMarkers.delete(object);
        }
      });
    }

    private _updateSelectionOutline({
      objectUnderCursor,
    }: {
      objectUnderCursor: gdjs.RuntimeObject | null;
    }) {
      if (!this._currentScene) return;

      const selectedObjects = this._selection.getSelectedObjects();

      // Add/update boxes for selected objects
      selectedObjects.forEach((object) =>
        this._createBoundingBoxIfNeeded(object)
      );
      if (
        objectUnderCursor &&
        !this._selectionBoxes.has(objectUnderCursor) &&
        !this.isInstanceSealed(objectUnderCursor) &&
        !this._selectionControls.isHovered() &&
        !this._draggedNewObject
      ) {
        this._createBoundingBoxIfNeeded(objectUnderCursor);
      }

      // Remove boxes for deselected objects
      this._selectionBoxes.forEach((box, object) => {
        const isHovered =
          object === objectUnderCursor && !this._isTransformControlsHovered;
        const isInSelection = selectedObjects.includes(object);
        if (!isInSelection && !isHovered) {
          box.setVisible(false);
          this._selectionBoxes.delete(object);
        } else {
          const isLocked = this.isInstanceLocked(object);

          box.setInstanceState(
            (isLocked || (!is3D(object) && this.getEditorMode() !== '2d-editor')
              ? instanceStateFlag.locked
              : 0) |
              (isInSelection ? instanceStateFlag.selected : 0) |
              (isHovered ? instanceStateFlag.hovered : 0)
          );
        }
      });

      this._selectionBoxes.forEach((box) => {
        box.update();
      });
    }

    private _createBoundingBoxIfNeeded(object: RuntimeObject): void {
      if (this._isSelectionHidden) {
        return;
      }
      {
        const objectBoxHelper = this._selectionBoxes.get(object);
        if (objectBoxHelper) {
          if (this._hasTopVisibleLayerChanged) {
            objectBoxHelper.setVisible(false);
            objectBoxHelper.setVisible(true);
          }
          return;
        }
      }

      const objectBoxHelper =
        this.getEditorMode() === '2d-editor'
          ? new ObjectSelectionBoxHelper2D(this, object)
          : new ObjectSelectionBoxHelper3D(this, object);
      objectBoxHelper.setVisible(true);
      this._selectionBoxes.set(object, objectBoxHelper);
    }

    setSelectionVisible(visible: boolean) {
      this._isSelectionHidden = !visible;
      if (!visible) {
        this._removeSelectionBoxes();
        this._selectionControls.remove();
      }
    }

    private _removeSelectionBoxes() {
      this._selectionBoxes.forEach((box) => {
        box.setVisible(false);
      });
      this._selectionBoxes.clear();
    }

    activate(enable: boolean) {
      if (enable) {
        // Nothing to do.
      } else {
        this._runtimeGame.getSoundManager().unmuteEverything('in-game-editor');
        this._selectionControls.remove();
        this._renderExtensionToolbars(null);

        // Cleanup selection boxes
        this._selectionBoxes.forEach((box) => {
          box.setVisible(false);
        });
        this._selectionBoxes.clear();
      }
    }

    setVisibleStatus(visible: boolean) {
      this._isVisible = visible;
    }

    _sendSelectionUpdate(options?: {
      hasSelectedObjectBeenModified?: boolean;
      isSendingBackSelectionForDefaultSize?: boolean;
      addedObjects?: Array<gdjs.RuntimeObject>;
      /** The instances that the added objects are copies of. */
      addedObjectsSourceInstances?: Map<gdjs.RuntimeObject, InstanceData>;
      removedObjects?: Array<gdjs.RuntimeObject>;
      objectToEdit?: gdjs.RuntimeObject | null;
    }) {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;

      const getPersistentUuidsFromObjects = (
        objects: Array<gdjs.RuntimeObject>
      ): Array<InstancePersistentUuidData> =>
        objects
          .map((object) => {
            if (!object.persistentUuid) return null;

            return { persistentUuid: object.persistentUuid };
          })
          .filter(isDefined);

      const getSelectedInstances = (
        objects: Array<gdjs.RuntimeObject>
      ): Array<InstancePersistentUuidData> =>
        objects
          .map((object) => {
            if (!object.persistentUuid) {
              return null;
            }
            return {
              persistentUuid: object.persistentUuid,
              defaultWidth: object.getOriginalWidth(),
              defaultHeight: object.getOriginalHeight(),
              defaultDepth: is3D(object)
                ? object.getOriginalDepth()
                : undefined,
            };
          })
          .filter(isDefined);

      const updatedInstances =
        options && options.hasSelectedObjectBeenModified
          ? this._selection
              .getSelectedObjects()
              .map((object) => this.getInstanceDataFromRuntimeObject(object))
              .filter(isDefined)
          : [];

      const addedObjectsSourceInstances =
        options && options.addedObjectsSourceInstances;
      const addedInstances =
        options && options.addedObjects
          ? options.addedObjects
              .map((object) =>
                this.getInstanceDataFromRuntimeObject(
                  object,
                  addedObjectsSourceInstances
                    ? addedObjectsSourceInstances.get(object)
                    : undefined
                )
              )
              .filter(isDefined)
          : [];

      const removedInstances =
        options && options.removedObjects ? options.removedObjects : [];

      this._removeInstances(removedInstances);
      this._updateInstances(updatedInstances);
      this._addInstances(addedInstances);

      debuggerClient.sendInstanceChanges({
        isSendingBackSelectionForDefaultSize: options
          ? options.isSendingBackSelectionForDefaultSize || false
          : false,
        updatedInstances,
        addedInstances,
        selectedInstances: getSelectedInstances(
          this._selection.getSelectedObjects()
        ),
        removedInstances: getPersistentUuidsFromObjects(removedInstances),
        objectNameToEdit:
          options && options.objectToEdit
            ? options.objectToEdit.getName()
            : null,
      });
    }

    private getInstanceDataFromRuntimeObject(
      runtimeObject: gdjs.RuntimeObject,
      sourceInstance?: InstanceData
    ): InstanceData | null {
      if (!runtimeObject.persistentUuid) return null;

      const width = runtimeObjectHelper.getObjectWidth(runtimeObject);
      const height = runtimeObjectHelper.getObjectHeight(runtimeObject);
      const depth = !is3D(runtimeObject) ? undefined : runtimeObject.getDepth();
      const defaultWidth = runtimeObject.getOriginalWidth();
      const defaultHeight = runtimeObject.getOriginalHeight();
      const defaultDepth = !is3D(runtimeObject)
        ? undefined
        : runtimeObject.getOriginalDepth();

      const oldData =
        sourceInstance || this._getInstanceData(runtimeObject.persistentUuid);
      const instanceData: InstanceData = {
        name: runtimeObject.getName(),
        zOrder: runtimeObject.getZOrder(),
        persistentUuid: runtimeObject.persistentUuid,
        x: runtimeObject.getX(),
        y: runtimeObject.getY(),
        z: !is3D(runtimeObject) ? undefined : runtimeObject.getZ(),
        layer: runtimeObject.getLayer(),
        angle: runtimeObject.getAngle(),
        rotationY: !is3D(runtimeObject)
          ? undefined
          : runtimeObject.getRotationY(),
        rotationX: !is3D(runtimeObject)
          ? undefined
          : runtimeObject.getRotationX(),
        // The default size of a text is the size of its text: it changes with
        // the wrapping width, so it can't be compared to the instance size.
        customSize: width !== defaultWidth || height !== defaultHeight,
        width,
        height,
        depth: depth === defaultDepth ? undefined : depth,
        locked: oldData ? oldData.locked : false,
        sealed: oldData ? oldData.sealed : false,
        // Not modified by the InGameEditor (which always shows instances,
        // even those hidden at start), but must be preserved:
        hidden: oldData ? oldData.hidden : undefined,
        // Not modified by the InGameEditor itself: the editor only lowers
        // the opacity for edition, and flipping is changed from the IDE
        // (which then sends the updated instance data). But they must be
        // preserved:
        opacity: oldData ? oldData.opacity : undefined,
        flippedX: oldData ? oldData.flippedX : undefined,
        flippedY: oldData ? oldData.flippedY : undefined,
        flippedZ: oldData ? oldData.flippedZ : undefined,
        // Only known for a copy (from its source instance): the editor does not read them from the object.
        numberProperties: sourceInstance ? sourceInstance.numberProperties : [],
        //@ts-ignore
        stringProperties: runtimeObject.getStringProperties
          ? //@ts-ignore
            runtimeObject.getStringProperties()
          : [],
        behaviorOverridings:
          this.getBehaviorOverridingsFromRuntimeObject(runtimeObject),
        initialVariables: sourceInstance ? sourceInstance.initialVariables : [],
        // @ts-ignore
        defaultWidth,
        defaultHeight,
        defaultDepth,
      };

      return instanceData;
    }

    private getBehaviorOverridingsFromRuntimeObject(
      runtimeObject: gdjs.RuntimeObject
    ): Array<BehaviorData & any> {
      const behaviorOverridings: Array<BehaviorData & any> = [];
      const objectData = runtimeObject
        .getInstanceContainer()
        ._objects.get(runtimeObject.getName());
      for (const behaviorData of objectData.behaviors) {
        const behavior = runtimeObject.getBehavior(behaviorData.name);
        //@ts-ignore
        const properties = behavior.getProperties
          ? //@ts-ignore
            behavior.getProperties()
          : null;
        if (!properties) {
          continue;
        }
        const behaviorOverriding: BehaviorData & any = {};
        for (const propertyName in properties) {
          const propertyValue = properties[propertyName];
          behaviorOverriding[propertyName] = propertyValue;
        }
        behaviorOverriding.name = behaviorData.name;
        behaviorOverriding.type = behaviorData.type;
        behaviorOverridings.push(behaviorOverriding);
      }
      return behaviorOverridings;
    }

    private _removeInstances(
      removedInstances: Array<{ persistentUuid: string | null }>
    ) {
      for (const removedInstance of removedInstances) {
        // TODO: Might be worth indexing instances data
        const instanceIndex = this._editedInstanceDataList.findIndex(
          (instance) =>
            instance.persistentUuid === removedInstance.persistentUuid
        );
        if (instanceIndex >= 0) {
          this._editedInstanceDataList.splice(instanceIndex, 1);
        }
      }
    }

    private _updateInstances(updatedInstances: Array<InstanceData>) {
      for (const updatedInstance of updatedInstances) {
        const oldInstance = this._getInstanceData(
          updatedInstance.persistentUuid
        );
        if (oldInstance) {
          gdjs.HotReloader.assignOrDelete(oldInstance, updatedInstance, [
            // These are never modified by the InGameEditor, so don't update them:
            'initialVariables',
            'numberProperties',
            'stringProperties',
          ]);
        }
      }
    }

    private _getInstanceData(
      persistentUuid: string | null
    ): InstanceData | null {
      // TODO: Might be worth indexing instances data
      return persistentUuid
        ? this._editedInstanceDataList.find(
            (instanceData) => instanceData.persistentUuid === persistentUuid
          ) || null
        : null;
    }

    isInstanceLocked(object: gdjs.RuntimeObject): boolean {
      const instanceData = this._getInstanceData(object.persistentUuid);
      return !!instanceData && !!instanceData.locked;
    }

    isInstanceSealed(object: gdjs.RuntimeObject): boolean {
      const instanceData = this._getInstanceData(object.persistentUuid);
      return !!instanceData && !!instanceData.sealed;
    }

    /**
     * Instances hidden at start stay visible in the editor, but extensions
     * can use this to disable what can't be shown as "hidden" (like lights).
     */
    isInstanceHiddenAtStart(object: gdjs.RuntimeObject): boolean {
      const instanceData = this._getInstanceData(object.persistentUuid);
      return !!instanceData && !!instanceData.hidden;
    }

    private _addInstances(addedInstances: Array<InstanceData>) {
      for (const addedInstance of addedInstances) {
        this._editedInstanceDataList.push(addedInstance);
      }
    }

    private _updateInnerAreaOutline(): void {
      if (!this._currentScene) return;

      // In 3D, we want to avoid the outline to be too much visible because its
      // only use is to show something for empty scenes.
      const layer =
        this.getEditorMode() === '2d-editor'
          ? this.getTopVisibleLayer()
          : this._getCameraLayer('');
      if (!layer) {
        return;
      }
      const threeGroup = layer.getRenderer().getThreeGroup();
      if (!threeGroup) {
        return;
      }
      if (!this._threeInnerArea) {
        const boxMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            alphaTest: 1,
          })
        );
        boxMesh.position.x = 0.5;
        boxMesh.position.y = 0.5;
        boxMesh.position.z = 0.5;
        const box = new THREE.BoxHelper(boxMesh, '#444444');
        box.rotation.order = 'ZYX';
        box.material.depthTest = false;
        if (this.getEditorMode() === '2d-editor') {
          box.material.depthTest = false;
          box.renderOrder = Number.MAX_SAFE_INTEGER;
        } else {
          box.material.depthTest = true;
          box.renderOrder = 0;
        }
        box.material.fog = false;
        const container = new THREE.Group();
        container.rotation.order = 'ZYX';
        container.add(box);
        threeGroup.add(container);
        this._threeInnerArea = container;
      }
      const threeInnerArea = this._threeInnerArea;
      // Make sure it moves to the current top layer.
      if (this._hasTopVisibleLayerChanged) {
        threeInnerArea.removeFromParent();
      }
      if (!threeInnerArea.parent) {
        threeGroup.add(threeInnerArea);
      }
      if (this._innerArea) {
        const innerArea = this._innerArea;
        threeInnerArea.scale.x = innerArea.max[0] - innerArea.min[0];
        threeInnerArea.scale.y = innerArea.max[1] - innerArea.min[1];
        threeInnerArea.scale.z = innerArea.max[2] - innerArea.min[2];
        threeInnerArea.position.x = innerArea.min[0];
        threeInnerArea.position.y = innerArea.min[1];
        threeInnerArea.position.z = innerArea.min[2];
      } else {
        threeInnerArea.scale.x = this._runtimeGame.getOriginalWidth();
        threeInnerArea.scale.y = this._runtimeGame.getOriginalHeight();
        threeInnerArea.scale.z = 0.01;
        threeInnerArea.position.x = 0;
        threeInnerArea.position.y = 0;
        threeInnerArea.position.z = 0;
      }
    }

    private _updateWindowMaskOutline(): void {
      if (!this._currentScene) return;

      if (this._threeWindowMask && this.getEditorMode() === '3d-editor') {
        this._threeWindowMask.removeFromParent();
        return;
      }

      const layer = this.getTopVisibleLayer();
      if (!layer) {
        return;
      }
      const threeGroup = layer.getRenderer().getThreeGroup();
      if (!threeGroup) {
        return;
      }
      if (!this._threeWindowMask) {
        const boxMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            alphaTest: 1,
          })
        );
        const box = new THREE.BoxHelper(boxMesh, '#000000');
        box.rotation.order = 'ZYX';
        box.material.depthTest = false;
        box.material.depthTest = false;
        box.renderOrder = Number.MAX_SAFE_INTEGER;
        box.material.fog = false;
        const container = new THREE.Group();
        container.rotation.order = 'ZYX';
        container.add(box);
        this._threeWindowMask = container;
      }
      const threeWindowMask = this._threeWindowMask;
      if (
        this._instancesEditorSettings &&
        !this._instancesEditorSettings.windowMask
      ) {
        threeWindowMask.removeFromParent();
        return;
      }
      // Make sure it moves to the current top layer.
      if (this._hasTopVisibleLayerChanged) {
        threeWindowMask.removeFromParent();
      }
      if (!threeWindowMask.parent) {
        threeGroup.add(threeWindowMask);
      }
      threeWindowMask.scale.x = this._runtimeGame.getOriginalWidth();
      threeWindowMask.scale.y = this._runtimeGame.getOriginalHeight();
      threeWindowMask.scale.z = 0.01;
      threeWindowMask.position.x = layer.getCameraX();
      threeWindowMask.position.y = layer.getCameraY();
      threeWindowMask.position.z = 0;
    }

    private _isRightClick(): boolean {
      return (
        this._runtimeGame.getInputManager().isMouseButtonReleased(1) &&
        this._rightCursorButtonWatcher.hasCursorStayedStillWhilePressed({
          toleranceRadius: 10,
        }) &&
        !this._getEditorCamera().hasChangedWhileRightButtonPressed()
      );
    }

    private _handleContextMenu() {
      const inputManager = this._runtimeGame.getInputManager();
      if (this._isRightClick()) {
        this._sendOpenContextMenu(
          inputManager.getCursorX(),
          inputManager.getCursorY()
        );
      }
    }

    private _sendOpenContextMenu(cursorX: float, cursorY: float) {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;

      debuggerClient.sendOpenContextMenu(
        cursorX,
        cursorY,
        this._getCursorIn3D()
      );
    }

    private _handleShortcuts() {
      const inputManager = this._runtimeGame.getInputManager();
      let alreadyHandledShortcut = false;
      if (isControlPressedOnly(inputManager)) {
        // Note: use `wasKeyJustPressed` instead of `wasKeyReleased` to avoid
        // macOS stealing the key release ("key up") information
        // when the "Meta" key is pressed.
        if (inputManager.wasKeyJustPressed(Z_KEY)) {
          this._sendUndo();
          alreadyHandledShortcut = true;
        } else if (inputManager.wasKeyJustPressed(Y_KEY)) {
          this._sendRedo();
          alreadyHandledShortcut = true;
        } else if (inputManager.wasKeyJustPressed(C_KEY)) {
          this._sendCopy();
          alreadyHandledShortcut = true;
        } else if (inputManager.wasKeyJustPressed(V_KEY)) {
          this._sendPaste();
          alreadyHandledShortcut = true;
        } else if (inputManager.wasKeyJustPressed(X_KEY)) {
          this._sendCut();
          alreadyHandledShortcut = true;
        } else if (inputManager.wasKeyJustPressed(D_KEY)) {
          this._sendDuplicate();
          alreadyHandledShortcut = true;
        }
      }
      if (isControlPlusShiftPressedOnly(inputManager)) {
        if (inputManager.wasKeyJustPressed(Z_KEY)) {
          this._sendRedo();
          alreadyHandledShortcut = true;
        }
      }

      // Send the shortcut to the editor (as the iframe does not bubble up
      // the event to the parent window).
      if (!alreadyHandledShortcut) {
        this._forwardShortcutsToEditor(inputManager);
      }
    }

    private _sendUndo() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendUndo();
    }

    private _sendRedo() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendRedo();
    }

    private _sendCopy() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendCopy();
    }

    private _sendPaste() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendPaste(this._getCursorIn3D());
    }

    private _sendCut() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendCut();
    }

    private _sendDuplicate() {
      const debuggerClient = this._runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendDuplicate();
    }

    private _forwardShortcutsToEditor(inputManager: gdjs.InputManager) {
      const isCtrlPressed =
        inputManager.isKeyPressed(LEFT_CTRL_KEY) ||
        inputManager.isKeyPressed(RIGHT_CTRL_KEY);
      const isMetaPressed =
        inputManager.isKeyPressed(LEFT_META_KEY) ||
        inputManager.isKeyPressed(RIGHT_META_KEY);
      const isShiftKeyPressed = isShiftPressed(inputManager);
      const isAltKeyPressed = isAltPressed(inputManager);

      if (
        !isCtrlPressed &&
        !isMetaPressed &&
        !isAltKeyPressed &&
        !isShiftKeyPressed
      ) {
        return;
      }

      for (const locationAwareKeyCode of this._runtimeGame
        .getInputManager()
        .exceptionallyGetAllJustPressedKeys()) {
        const keyCode =
          exceptionallyGetKeyCodeFromLocationAwareKeyCode(locationAwareKeyCode);

        // A shortcut of the in-game editor is handled here, not by the IDE.
        if (this._shortcuts.isShortcutKey(inputManager, keyCode)) continue;

        const debuggerClient = this._runtimeGame._debuggerClient;
        if (debuggerClient) {
          debuggerClient.sendKeyboardShortcut({
            keyCode,
            metaKey: isMetaPressed,
            ctrlKey: isCtrlPressed,
            altKey: isAltKeyPressed,
            shiftKey: isShiftKeyPressed,
          });
        }
      }
    }

    cancelDragNewInstance() {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      if (this._draggedNewObject) {
        this._draggedNewObject.deleteFromScene();
        this._draggedNewObject = null;
      }
    }

    /**
     * Add an instance of an object as if it was dropped at the center (or
     * upper center) of the part of the view not covered by the editor panels.
     */
    addNewInstanceInVisibleArea(
      name: string,
      targetPosition: 'center' | 'upperCenter'
    ) {
      const inputManager = this._runtimeGame.getInputManager();
      const cursorX = inputManager.getCursorX();
      const cursorY = inputManager.getCursorY();
      const { minX, minY, maxX, maxY } = this._visibleScreenArea;
      inputManager._setCursorPosition(
        ((minX + maxX) / 2) * this._runtimeGame.getGameResolutionWidth(),
        (minY +
          (maxY - minY) * (targetPosition === 'upperCenter' ? 0.25 : 0.5)) *
          this._runtimeGame.getGameResolutionHeight()
      );
      this.dragNewInstance({ name, dropped: false, isAltPressed: false });
      this.dragNewInstance({ name, dropped: true, isAltPressed: false });
      inputManager._setCursorPosition(cursorX, cursorY);
    }

    dragNewInstance({
      name,
      dropped,
      isAltPressed,
    }: {
      name: string;
      dropped: boolean;
      isAltPressed: boolean;
    }) {
      const currentScene = this._currentScene;
      if (!currentScene) return;
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      const selectedLayer = this.getEditorLayer(this._selectedLayerName);
      if (!selectedLayer) return;

      const inputManager = this._runtimeGame.getInputManager();

      if (this._draggedNewObject && this._draggedNewObject.getName() !== name) {
        this._draggedNewObject.deleteFromScene();
        this._draggedNewObject = null;
      }

      if (!this._draggedNewObject) {
        // The object can still be unknown if the game was not reloaded yet
        // after the object was created or renamed. Don't let `createObject`
        // fall back on a placeholder that would be added to the scene.
        if (!editedInstanceContainer.isObjectRegistered(name)) return;
        editedInstanceContainer._setLayerDefaultZOrders();
        const newObject = editedInstanceContainer.createObject(name);
        if (!newObject) return;
        if (!is3D(newObject) && this.getEditorMode() !== '2d-editor') {
          editedInstanceContainer.markObjectForDeletion(newObject);
          return;
        }
        newObject.persistentUuid = gdjs.makeUuid();
        newObject.setLayer(selectedLayer.getName());
        newObject.setZOrder(selectedLayer.getDefaultZOrder());
        this._draggedNewObject = newObject;
      }

      // We don't update the object position when it's dropped because it makes
      // the object shift a bit.
      // It seems that newIDE doesn't send the last cursor position even when
      // the cursor stay still for several frames. The right position is only
      // sent it when the object is dropped which make the shift.
      // To reproduce the issue:
      // - remove the `if`
      // - drag the object vertically very fast
      // - stay still
      // - drop the object
      if (!dropped) {
        let isCursorFound = false;
        let cursorX = 0;
        let cursorY = 0;
        let cursorZ = 0;
        if (is3D(this._draggedNewObject)) {
          const cursor = this._getCursorIn3D([this._draggedNewObject]);
          if (cursor) {
            [cursorX, cursorY, cursorZ] = cursor;
            isCursorFound = true;
          }
        } else {
          const projectedCursor = this._getProjectedCursor();
          if (projectedCursor) {
            [cursorX, cursorY] = projectedCursor;
            isCursorFound = true;
          }
        }
        if (isCursorFound) {
          this._editorGrid.setNormal('Z');
          this._editorGrid.setPosition(cursorX, cursorY, cursorZ);
          const cameraLayer = this._getCameraLayer(
            this._draggedNewObject.getLayer()
          );
          const threeScene = cameraLayer
            ? cameraLayer.getRenderer().getThreeScene()
            : null;
          if (threeScene) {
            this._editorGrid.setTreeScene(threeScene);
          }
          this._editorGrid.setVisible(true);
          if (this._editorGrid.isSnappingEnabled(inputManager, isAltPressed)) {
            const snappedX = this._editorGrid.getSnappedX(cursorX);
            const snappedY = this._editorGrid.getSnappedY(cursorY);
            if (is3D(this._draggedNewObject)) {
              cursorZ = this._getSurfaceZNear(
                snappedX,
                snappedY,
                cursorZ,
                // Slopes up to 2:1 are followed.
                2 * Math.hypot(snappedX - cursorX, snappedY - cursorY) + 1,
                this._draggedNewObject
              );
            }
            cursorX = snappedX;
            cursorY = snappedY;
          }
          this._draggedNewObject.setX(Math.round(cursorX));
          this._draggedNewObject.setY(Math.round(cursorY));
          // We don't round on Z because if cubes are stacked and there depth
          // is not round it would leave an interstice between them.
          if (is3D(this._draggedNewObject)) {
            this._draggedNewObject.setZ(cursorZ);
          }
        }
      }

      if (dropped) {
        if (this._draggedNewObject) {
          const isLayer3D = selectedLayer.getRenderer().getThreeGroup();
          // In the 3D editor, the cursor can be behind the camera or beyond what is rendered.
          if (isLayer3D && this.getEditorMode() === '3d-editor') {
            const cameraX = selectedLayer.getCameraX();
            const cameraY = selectedLayer.getCameraY();
            const cameraZ = getCameraZ(
              currentScene,
              selectedLayer.getName(),
              0
            );

            const closestIntersect = this._getClosestIntersectionUnderCursor({
              excludedObjects: [this._draggedNewObject],
            });

            let cursorX: float;
            let cursorY: float;
            let cursorZ: float;
            if (closestIntersect && is3D(this._draggedNewObject)) {
              cursorX = closestIntersect.point.x;
              cursorY = -closestIntersect.point.y;
              cursorZ = closestIntersect.point.z;
            } else {
              const projectedCursor = this._getProjectedCursor();
              if (!projectedCursor) {
                // Avoid to create an object behind the camera when it's dropped over the horizon.
                this.cancelDragNewInstance();
                return;
              }
              cursorX = projectedCursor[0];
              cursorY = projectedCursor[1];
              cursorZ = 0;
            }

            const cursorDistance = Math.hypot(
              cursorX - cameraX,
              cursorY - cameraY,
              cursorZ - cameraZ
            );
            if (
              cursorDistance >
              selectedLayer.getInitialCamera3DFarPlaneDistance()
            ) {
              // Avoid to create an object outside of the rendered area.
              this.cancelDragNewInstance();
              return;
            }
          }
          // Select it to be ready to edit it, like painting a tile map.
          this._selection.clear();
          this._selection.add(this._draggedNewObject);
          this._sendSelectionUpdate({
            addedObjects: [this._draggedNewObject],
          });
        }

        this._draggedNewObject = null;
        return;
      }
    }

    /**
     * @returns The cursor projected on the plane Z = 0 or `null` if the cursor is in the sky.
     */
    _getProjectedCursor(): FloatPoint | null {
      const currentScene = this._currentScene;
      if (!currentScene) return null;

      const layer = this._getCameraLayer('');
      if (!layer) {
        return null;
      }

      const cameraX = layer.getCameraX();
      const cameraY = layer.getCameraY();
      const cameraZ = getCameraZ(currentScene, layer.getName(), 0);

      const cursorX = gdjs.evtTools.input.getCursorX(
        currentScene,
        layer.getName(),
        0
      );
      const cursorY = gdjs.evtTools.input.getCursorY(
        currentScene,
        layer.getName(),
        0
      );

      const deltaX = cursorX - cameraX;
      const deltaY = cursorY - cameraY;
      const deltaZ = 0 - cameraZ;

      const threeCamera = layer.getRenderer().getThreeCamera();
      if (!threeCamera) {
        return [cursorX, cursorY];
      }
      const { forward } = getCameraForwardVector(threeCamera);
      // It happens when the cursor is over the horizon and projected on the plane Z = 0.
      const isCursorBehindTheCamera =
        forward.dot(new THREE.Vector3(deltaX, deltaY, deltaZ)) < 1;
      if (isCursorBehindTheCamera) {
        return null;
      }
      return [cursorX, cursorY];
    }

    /**
     * @returns The canvas point projected on the plane Z = 0 or `null` if the canvas point is in the sky.
     */
    _getProjectedPoint(cursor: FloatPoint): FloatPoint | null {
      const currentScene = this._currentScene;
      if (!currentScene) return null;

      const layer = this._getCameraLayer('');
      if (!layer) {
        return null;
      }
      const projectedCursor = layer.convertCoords(
        cursor[0],
        cursor[1],
        0,
        cursor
      );

      const cameraX = layer.getCameraX();
      const cameraY = layer.getCameraY();
      const cameraZ = getCameraZ(currentScene, layer.getName(), 0);

      const cursorX = projectedCursor[0];
      const cursorY = projectedCursor[1];

      const threeCamera = layer.getRenderer().getThreeCamera();
      if (!threeCamera) {
        return projectedCursor;
      }
      const { forward } = getCameraForwardVector(threeCamera);
      const deltaX = cursorX - cameraX;
      const deltaY = cursorY - cameraY;
      const deltaZ = 0 - cameraZ;
      // It happens when the cursor is over the horizon and projected on the plane Z = 0.
      const isCursorBehindTheCamera =
        forward.dot(new THREE.Vector3(deltaX, deltaY, deltaZ)) < 1;
      if (isCursorBehindTheCamera) {
        return null;
      }
      return projectedCursor;
    }

    reloadInstances(
      instances: Array<InstanceData>,
      hotReloadBehaviorOverridings: (
        newInstance: InstanceData,
        runtimeObject: gdjs.RuntimeObject
      ) => void
    ) {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      // TODO: Might be worth indexing instances data and runtime objects by their
      // persistentUuid (See HotReloader.indexByPersistentUuid).
      editedInstanceContainer
        .getAdhocListOfAllInstances()
        .forEach((runtimeObject) => {
          const instance = instances.find(
            (instance) =>
              instance.persistentUuid === runtimeObject.persistentUuid
          );
          if (instance) {
            runtimeObject.setX(instance.x);
            runtimeObject.setY(instance.y);
            if (isTextObject(runtimeObject)) {
              runtimeObject.setWrapping(instance.customSize);
            }
            if (instance.customSize) {
              runtimeObject.setWidth(instance.width);
              runtimeObject.setHeight(instance.height);
            } else {
              runtimeObject.setWidth(runtimeObject.getOriginalWidth());
              runtimeObject.setHeight(runtimeObject.getOriginalHeight());
            }
            runtimeObject.setAngle(instance.angle);
            runtimeObject.setLayer(instance.layer);
            runtimeObject.setZOrder(instance.zOrder);
            if (is3D(runtimeObject)) {
              runtimeObject.setZ(instance.z === undefined ? 0 : instance.z);
              runtimeObject.setRotationX(
                instance.rotationX == undefined ? 0 : instance.rotationX
              );
              runtimeObject.setRotationY(
                instance.rotationY == undefined ? 0 : instance.rotationY
              );
              runtimeObject.setDepth(
                instance.depth == undefined
                  ? runtimeObject.getOriginalDepth()
                  : instance.depth
              );
            }
            runtimeObject.extraInitializationFromInitialInstance(instance);
            hotReloadBehaviorOverridings(instance, runtimeObject);
            gdjs.RuntimeObject.applyInGameEditorMinimumOpacity(runtimeObject);
          }
        });
      this._updateInstances(instances);
      if (!this._isSelectionHidden) {
        this._selectionControls.forceUpdate();
      }
      // Always send back default size to make sure the side panel display the
      // right size. This is particulary useful when text object size are reset
      // since their default size changes.
      this._sendSelectionUpdate({ isSendingBackSelectionForDefaultSize: true });
    }

    addInstances(instances: Array<InstanceData>) {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      editedInstanceContainer.createObjectsFrom(instances, 0, 0, 0, true);
      this._addInstances(instances);
    }

    private _getDeletableSelectedObjects(): Array<gdjs.RuntimeObject> {
      return this._selection
        .getSelectedObjects()
        .filter((object) => !this.isInstanceLocked(object));
    }

    deleteSelection() {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      const removedObjects = this._getDeletableSelectedObjects();
      this._removeInstances(removedObjects);
      for (const object of removedObjects) {
        object.deleteFromScene();
        this._selection.remove(object);
      }
    }

    private _isInstanceSelectable(object: gdjs.RuntimeObject): boolean {
      const layer = this.getEditorLayer(object.getLayer());
      return (
        !!layer &&
        layer.isVisible() &&
        !layer._initialLayerData.isLocked &&
        !this.isInstanceSealed(object)
      );
    }

    private _isThreeObjectVisible(threeObject: THREE.Object3D): boolean {
      let currentThreeObject: THREE.Object3D | null = threeObject;
      while (currentThreeObject) {
        if (!currentThreeObject.visible) return false;
        currentThreeObject = currentThreeObject.parent;
      }
      return true;
    }

    private setRayFromCursor(
      raycaster: THREE.Raycaster,
      threeCamera: THREE.Camera
    ) {
      const inputManager = this._runtimeGame.getInputManager();
      const normalizedDeviceCoordinates = this._getTempVector2d(
        this._getNormalizedScreenX(inputManager.getCursorX()),
        this._getNormalizedScreenY(inputManager.getCursorY())
      );
      raycaster.setFromCamera(normalizedDeviceCoordinates, threeCamera);
    }

    _raycastFromCursorOnTopLayer(
      objects: Array<THREE.Object3D>
    ): Array<THREE.Intersection> {
      const topVisibleLayer = this.getTopVisibleLayer();
      if (!topVisibleLayer) {
        return [];
      }
      const runtimeLayerRender = topVisibleLayer.getRenderer();
      const threeCamera = runtimeLayerRender.getThreeCamera();
      if (!threeCamera) {
        return [];
      }
      this.setRayFromCursor(this._raycaster, threeCamera);
      return this._raycaster.intersectObjects(objects, true);
    }

    // TODO: Cache the result for the frame
    private _getClosestIntersectionUnderCursor(
      options: {
        excludedObjects?: Array<gdjs.RuntimeObject>;
        ignoreUnselectableInstances?: boolean;
      } = {}
    ): THREE.Intersection | null {
      const { excludedObjects, ignoreUnselectableInstances } = options;
      const closestHit = this._getClosestIntersection({
        raycaster: this._raycaster,
        setRay: (raycaster, threeCamera) =>
          this.setRayFromCursor(raycaster, threeCamera),
        excludedObjects,
        // Unselectable instances are skipped when picking an object, so that
        // objects behind them can be selected.
        isRuntimeObjectIgnored: ignoreUnselectableInstances
          ? (runtimeObject) =>
              !!runtimeObject && !this._isInstanceSelectable(runtimeObject)
          : undefined,
      });
      return closestHit ? closestHit.intersect : null;
    }

    /**
     * Find the closest visible 3D mesh hit by a ray, in all the visible
     * layers.
     * @returns The intersection, with its distance and point in the scene
     * units, and the instance it belongs to (if any).
     */
    private _getClosestIntersection({
      raycaster,
      setRay,
      excludedObjects,
      isRuntimeObjectIgnored,
    }: {
      raycaster: THREE.Raycaster;
      /** Set the ray in the Three.js world coordinates of a layer. */
      setRay: (
        raycaster: THREE.Raycaster,
        threeCamera: THREE.Camera,
        threeGroup: THREE.Group
      ) => void;
      excludedObjects?: Array<gdjs.RuntimeObject>;
      isRuntimeObjectIgnored?: (
        runtimeObject: gdjs.RuntimeObject | null
      ) => boolean;
    }): {
      intersect: THREE.Intersection;
      runtimeObject: gdjs.RuntimeObject | null;
    } | null {
      const currentScene = this._currentScene;
      const threeRenderer = this._runtimeGame.getRenderer().getThreeRenderer();
      if (!currentScene || !threeRenderer) return null;

      // Only check layer 0, on which Three.js objects are by default,
      // and move selection boxes + dragged object to layer 1 so they
      // are not considered by raycasting.
      raycaster.layers.set(0);
      this._selectionBoxes.forEach((box) => box.setLayer(1));
      if (this._threeInnerArea) {
        for (const child of this._threeInnerArea.children) {
          child.layers.set(1);
        }
      }
      if (this._threeWindowMask) {
        for (const child of this._threeWindowMask.children) {
          child.layers.set(1);
        }
      }
      if (excludedObjects) {
        for (const excludedObject of excludedObjects) {
          if (is3D(excludedObject)) {
            const draggedRendererObject = excludedObject.get3DRendererObject();
            if (draggedRendererObject) {
              draggedRendererObject.layers.set(1);
              draggedRendererObject.traverse((object) => object.layers.set(1));
            }
          }
        }
      }

      let closestHit: {
        intersect: THREE.Intersection;
        runtimeObject: gdjs.RuntimeObject | null;
      } | null = null;
      const worldScale = currentScene.getRenderer3DWorldScale();
      const layerNames: Array<string> = [];
      currentScene.getAllLayerNames(layerNames);
      layerNames.forEach((layerName) => {
        const runtimeLayer = currentScene.getLayer(layerName);
        // Three.js raycasting ignores the visibility of objects.
        if (!runtimeLayer.isVisible()) return;
        const runtimeLayerRender = runtimeLayer.getRenderer();
        const threeCamera = runtimeLayerRender.getThreeCamera();
        const threeGroup = runtimeLayerRender.getThreeGroup();
        if (!threeCamera || !threeGroup) return;

        // Note that raycasting is done by Three.js, which means it could slow down
        // if lots of 3D objects are shown. We consider that if this needs improvements,
        // this must be handled by the game engine culling
        setRay(raycaster, threeCamera, threeGroup);
        const intersects = raycaster.intersectObjects(
          threeGroup.children,
          true
        );

        // Three.js raycasting ignores visibility, so hidden objects are skipped
        // here.
        for (const intersect of intersects) {
          if (!this._isThreeObjectVisible(intersect.object)) continue;
          const runtimeObject = this._getObject3D(intersect.object);
          if (isRuntimeObjectIgnored && isRuntimeObjectIgnored(runtimeObject))
            continue;

          intersect.distance *= worldScale;
          intersect.point.x *= worldScale;
          intersect.point.y *= worldScale;
          intersect.point.z *= worldScale;
          if (
            !closestHit ||
            intersect.distance < closestHit.intersect.distance
          ) {
            closestHit = { intersect, runtimeObject };
          }
          break;
        }
      });

      // Reset selection boxes layers so they are properly displayed.
      this._selectionBoxes.forEach((box) => box.setLayer(0));
      if (this._threeInnerArea) {
        for (const child of this._threeInnerArea.children) {
          child.layers.set(0);
        }
      }
      if (this._threeWindowMask) {
        for (const child of this._threeWindowMask.children) {
          child.layers.set(0);
        }
      }
      // Also reset the layer of the object being added.
      if (excludedObjects) {
        for (const excludedObject of excludedObjects) {
          if (is3D(excludedObject)) {
            const draggedRendererObject = excludedObject.get3DRendererObject();
            if (draggedRendererObject) {
              draggedRendererObject.layers.set(0);
              draggedRendererObject.traverse((object) => object.layers.set(0));
            }
          }
        }
      }

      return closestHit;
    }

    /**
     * Find, for each ray, the first instance it hits, as shown in the editor:
     * the 3D meshes, or the hitboxes of the 2D objects.
     */
    raycast(request: InGameEditorRaycastRequest): {
      editedLocation: InGameEditorEditedLocation | null;
      hits: Array<InGameEditorRaycastHit | null>;
    } {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!this._currentScene || !editedInstanceContainer) {
        return { editedLocation: null, hits: request.rays.map(() => null) };
      }
      // Like at each frame, so that the objects show the last changes sent
      // by the editor: the meshes of custom objects are only updated by their
      // events, and their position before being rendered. Frames are not
      // rendered while the editor is hidden.
      editedInstanceContainer._updateObjectsForInGameEditor();
      this._currentScene._updateObjectsPreRender();
      const includedObjectNames = request.includedObjectNames
        ? new Set(request.includedObjectNames)
        : null;
      const excludedObjectNames = new Set(request.excludedObjectNames);
      const excludedInstanceUuids = new Set(request.excludedInstanceUuids);
      const isFilteredOut = (runtimeObject: gdjs.RuntimeObject): boolean =>
        (!!includedObjectNames &&
          !includedObjectNames.has(runtimeObject.getName())) ||
        excludedObjectNames.has(runtimeObject.getName()) ||
        (!!runtimeObject.persistentUuid &&
          excludedInstanceUuids.has(runtimeObject.persistentUuid));
      const isRuntimeObjectIgnored = (
        runtimeObject: gdjs.RuntimeObject | null,
        ray: InGameEditorRay
      ): boolean =>
        !runtimeObject ||
        (!!ray.excludedInstanceUuid &&
          runtimeObject.persistentUuid === ray.excludedInstanceUuid) ||
        isFilteredOut(runtimeObject);

      if (request.mode === '2d') {
        return {
          editedLocation: this._editedLocation,
          hits: request.rays.map((ray) =>
            this._raycast2D(
              ray,
              editedInstanceContainer,
              isRuntimeObjectIgnored
            )
          ),
        };
      }
      // The meshes of the objects filtered out are not tested at all: a mesh
      // with many triangles (like water) would be tested by every ray.
      const leftOutThreeObjects: Array<{
        threeObject: THREE.Object3D;
        layersMask: integer;
      }> = [];
      for (const runtimeObject of editedInstanceContainer.getAdhocListOfAllInstances()) {
        if (!is3D(runtimeObject) || !isFilteredOut(runtimeObject)) continue;
        const rendererObject = runtimeObject.get3DRendererObject();
        if (!rendererObject) continue;
        rendererObject.traverse((threeObject) => {
          leftOutThreeObjects.push({
            threeObject,
            layersMask: threeObject.layers.mask,
          });
          threeObject.layers.set(1);
        });
      }
      try {
        return {
          editedLocation: this._editedLocation,
          hits: this._raycast3D(request.rays, isRuntimeObjectIgnored),
        };
      } finally {
        for (const { threeObject, layersMask } of leftOutThreeObjects) {
          threeObject.layers.mask = layersMask;
        }
      }
    }

    private _raycast3D(
      rays: Array<InGameEditorRay>,
      isRuntimeObjectIgnored: (
        runtimeObject: gdjs.RuntimeObject | null,
        ray: InGameEditorRay
      ) => boolean
    ): Array<InGameEditorRaycastHit | null> {
      const currentScene = this._currentScene;
      if (!currentScene) return rays.map(() => null);
      // Instances changed by the editor since the last frame are not moved
      // yet in the Three.js world.
      const layerNames: Array<string> = [];
      currentScene.getAllLayerNames(layerNames);
      for (const layerName of layerNames) {
        const threeScene = currentScene
          .getLayer(layerName)
          .getRenderer()
          .getThreeScene();
        if (threeScene) threeScene.updateMatrixWorld();
      }

      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      return rays.map((ray) => {
        const closestHit = this._getClosestIntersection({
          raycaster: this._segmentRaycaster,
          setRay: (raycaster, threeCamera, threeGroup) => {
            threeGroup.localToWorld(
              from.set(ray.from[0], ray.from[1], ray.from[2])
            );
            threeGroup.localToWorld(to.set(ray.to[0], ray.to[1], ray.to[2]));
            const length = from.distanceTo(to);
            raycaster.set(from, to.sub(from).divideScalar(length || 1));
            raycaster.near = 0;
            raycaster.far = length;
          },
          isRuntimeObjectIgnored: (runtimeObject) =>
            isRuntimeObjectIgnored(runtimeObject, ray),
        });
        if (!closestHit || !closestHit.runtimeObject) return null;
        const { intersect, runtimeObject } = closestHit;
        return {
          x: intersect.point.x,
          y: -intersect.point.y,
          z: intersect.point.z,
          objectName: runtimeObject.getName(),
          instanceUuid: runtimeObject.persistentUuid,
        };
      });
    }

    /**
     * @returns The Z of the highest surface at X and Y between `z - distance`
     * and `z + distance`, or `z` if there is none.
     */
    private _getSurfaceZNear(
      x: float,
      y: float,
      z: float,
      distance: float,
      excludedObject: gdjs.RuntimeObject
    ): float {
      const [hit] = this._raycast3D(
        [{ from: [x, y, z + distance], to: [x, y, z - distance] }],
        (runtimeObject) => !runtimeObject || runtimeObject === excludedObject
      );
      return hit ? hit.z : z;
    }

    private _raycast2D(
      ray: InGameEditorRay,
      editedInstanceContainer: gdjs.RuntimeInstanceContainer,
      isRuntimeObjectIgnored: (
        runtimeObject: gdjs.RuntimeObject | null,
        ray: InGameEditorRay
      ) => boolean
    ): InGameEditorRaycastHit | null {
      const [fromX, fromY] = ray.from;
      const [toX, toY] = ray.to;
      let closestHit: InGameEditorRaycastHit | null = null;
      let closestSquaredDistance = Number.MAX_VALUE;
      for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
        if (
          is3D(object) ||
          object.isHidden() ||
          !editedInstanceContainer.getLayer(object.getLayer()).isVisible() ||
          isRuntimeObjectIgnored(object, ray)
        ) {
          continue;
        }
        const result = object.raycastTest(fromX, fromY, toX, toY, true);
        if (result.collision && result.closeSqDist < closestSquaredDistance) {
          closestSquaredDistance = result.closeSqDist;
          closestHit = {
            x: result.closeX,
            y: result.closeY,
            z: 0,
            objectName: object.getName(),
            instanceUuid: object.persistentUuid,
          };
        }
      }
      return closestHit;
    }

    _getCursorIn3D(
      excludedObjects?: Array<gdjs.RuntimeObject>
    ): Point3D | null {
      const closestIntersect = this._getClosestIntersectionUnderCursor({
        excludedObjects,
      });
      if (closestIntersect) {
        return [
          closestIntersect.point.x,
          -closestIntersect.point.y,
          closestIntersect.point.z,
        ];
      }
      const projectedCursor = this._getProjectedCursor();
      if (!projectedCursor) {
        return null;
      }
      return [projectedCursor[0], projectedCursor[1], 0];
    }

    private _getNormalizedScreenX(x: float): float {
      return (x / this._runtimeGame.getGameResolutionWidth()) * 2 - 1;
    }

    private _getNormalizedScreenY(y: float): float {
      return -(y / this._runtimeGame.getGameResolutionHeight()) * 2 + 1;
    }

    private _getUnormalizedScreenX(x: float): float {
      return ((x + 1) / 2) * this._runtimeGame.getGameResolutionWidth();
    }

    private _getUnormalizedScreenY(y: float): float {
      return ((-y + 1) / 2) * this._runtimeGame.getGameResolutionHeight();
    }

    private _getUnormalizedScreenPoint(point: FloatPoint): FloatPoint {
      point[0] = this._getUnormalizedScreenX(point[0]);
      point[1] = this._getUnormalizedScreenY(point[1]);
      return point;
    }

    getObjectUnderCursor(): gdjs.RuntimeObject | null {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) {
        return null;
      }
      const getLayerIndex = (object: gdjs.RuntimeObject) =>
        editedInstanceContainer._orderedLayers.indexOf(
          editedInstanceContainer.getLayer(object.getLayer())
        );
      const closestIntersect = this._getClosestIntersectionUnderCursor({
        ignoreUnselectableInstances: true,
      });
      const object3D = closestIntersect
        ? this._getObject3D(closestIntersect.object)
        : null;
      // Not `_getCursorIn3D`: it would hit the unselectable 3D instances
      // ignored above and hide the 2D objects in front of them.
      if (!this._getProjectedCursor()) {
        return object3D;
      }
      let topObject2D: gdjs.RuntimeObject | null = null;
      let topLayerIndex = 0;
      for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
        if (
          is3D(object) ||
          !this._isInstanceSelectable(object) ||
          !cursorOnObject(object)
        ) {
          continue;
        }
        const layerIndex = getLayerIndex(object);
        if (
          !topObject2D ||
          layerIndex > topLayerIndex ||
          (layerIndex === topLayerIndex &&
            object.getZOrder() > topObject2D.getZOrder())
        ) {
          topObject2D = object;
          topLayerIndex = layerIndex;
        }
      }
      if (!object3D) return topObject2D;
      // Each layer is drawn over the layers below it, even over their 3D
      // objects: a 2D object of a layer above the 3D object is in front.
      return topObject2D && topLayerIndex > getLayerIndex(object3D)
        ? topObject2D
        : object3D;
    }

    private _getObject3D(
      initialThreeObject: THREE.Object3D
    ): gdjs.RuntimeObject | null {
      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (!editedInstanceContainer) return null;

      // Walk back up the object hierarchy to find the runtime object.
      // We sadly need to do that because the intersection can be found on a Mesh or other
      // child Three.js object, instead of the one exposed by the gdjs.RuntimeObject.
      let threeObject: THREE.Object3D | null = initialThreeObject;
      while (threeObject) {
        const runtimeObject: gdjs.RuntimeObject | null =
          // @ts-ignore
          threeObject.gdjsRuntimeObject;
        if (runtimeObject) {
          let rootRuntimeObject = runtimeObject;
          while (
            rootRuntimeObject.getInstanceContainer() instanceof
              gdjs.CustomRuntimeObjectInstanceContainer &&
            rootRuntimeObject.getInstanceContainer() !== editedInstanceContainer
          ) {
            rootRuntimeObject = (
              rootRuntimeObject.getInstanceContainer() as gdjs.CustomRuntimeObjectInstanceContainer
            ).getOwner();
          }
          return rootRuntimeObject;
        }
        threeObject = threeObject.parent || null;
      }
      return null;
    }

    getCameraState(): EditorCameraState {
      return this._getEditorCamera().getCameraState();
    }

    restoreCameraState(editorCamera3D: EditorCameraState) {
      this._getEditorCamera().restoreCameraState(editorCamera3D);
    }

    getZoomFactor(): number {
      const currentScene = this.getCurrentScene();
      if (!currentScene) {
        return 1;
      }
      const topVisibleLayer = this.getTopVisibleLayer();
      if (!topVisibleLayer) {
        return 1;
      }
      const game = this.getRuntimeGame();
      let cameraCenter: FloatPoint | null = [
        game.getGameResolutionWidth() / 2,
        game.getGameResolutionHeight() / 2,
      ];
      cameraCenter = this._getProjectedPoint(cameraCenter);
      // Allow a stable grid divisions count when orbitting the camera in 3D.
      const cameraZ = gdjs.scene3d.camera.getCameraZ(currentScene, '', 0);
      const cameraDistance = cameraCenter
        ? Math.hypot(
            topVisibleLayer.getCameraX() - cameraCenter[0],
            topVisibleLayer.getCameraY() - cameraCenter[1],
            cameraZ
          )
        : Math.abs(cameraZ);
      return Math.min(
        Number.MAX_SAFE_INTEGER,
        (0.5 * topVisibleLayer.getHeight()) /
          (cameraDistance *
            Math.tan(
              0.5 * gdjs.toRad(topVisibleLayer.getCamera3DFieldOfView())
            ))
      );
    }

    getCameraCenterFor2D(): FloatPoint | null {
      const game = this.getRuntimeGame();
      let cameraCenter: FloatPoint | null = [
        game.getGameResolutionWidth() / 2,
        game.getGameResolutionHeight() / 2,
      ];
      return this._getProjectedPoint(cameraCenter);
    }

    private _handleTransformControlsMode() {
      const inputManager = this._runtimeGame.getInputManager();
      if (
        this._shortcuts.wasJustPressed(
          inputManager,
          'IN_GAME_EDITOR_TRANSLATE_MODE'
        )
      ) {
        this._selectionControls.setTransformControlsMode('translate');
      } else if (
        this._shortcuts.wasJustPressed(
          inputManager,
          'IN_GAME_EDITOR_ROTATE_MODE'
        )
      ) {
        this._selectionControls.setTransformControlsMode('rotate');
      } else if (
        this._shortcuts.wasJustPressed(
          inputManager,
          'IN_GAME_EDITOR_SCALE_MODE'
        )
      ) {
        this._selectionControls.setTransformControlsMode('scale');
      }
    }

    updateTargetFramerate(elapsedTime: float) {
      const inputManager = this._runtimeGame.getInputManager();
      if (
        inputManager.anyKeyPressed() ||
        inputManager.anyMouseButtonPressed() ||
        inputManager.getAllTouchIdentifiers().length > 0 ||
        inputManager.getMouseWheelDelta() !== 0 ||
        inputManager.getMouseWheelDeltaX() !== 0 ||
        inputManager.getMouseWheelDeltaZ() !== 0
      ) {
        this._timeSinceLastInteraction = 0;
      }
      if (this._draggedNewObject) {
        this._timeSinceLastInteraction = 0;
      }
      this._timeSinceLastInteraction += elapsedTime;

      // Adapt the framerate to avoid consuming too much CPU when the editor is not visible
      // or not interacted with.
      if (!this._isVisible) {
        this._runtimeGame.setMaximumFps(0.3);
      } else {
        if (this._timeSinceLastInteraction > 1000) {
          this._runtimeGame.setMaximumFps(10);
        } else {
          this._runtimeGame.setMaximumFps(60);
        }
      }
    }

    updateAndRender(renderOptions?: gdjs.RuntimeSceneRenderOptions) {
      if (!this._unregisterContextLostListener) {
        this._setupWebGLContextLostListener();
      }
      this.setCursorIcon('');

      const topVisibleLayer = this.getTopVisibleLayer();
      this._hasTopVisibleLayerChanged =
        this._lastTopVisibleLayer !== topVisibleLayer;
      this._lastTopVisibleLayer = topVisibleLayer;

      const objectUnderCursor: gdjs.RuntimeObject | null =
        this.getObjectUnderCursor();

      this._runtimeGame.getSoundManager().muteEverything('in-game-editor');

      const inputManager = this._runtimeGame.getInputManager();

      // Ensure we don't keep keys considered as pressed if the editor is blurred.
      if (!hasWindowFocus && this._windowHadFocus) {
        inputManager.releaseAllPressedKeys();
      }
      this._windowHadFocus = hasWindowFocus;

      // Update the state of the mouse/cursor for this frame.
      this._leftCursorButtonWatcher.step(this);
      this._rightCursorButtonWatcher.step(this);
      this._middleCursorButtonWatcher.step(this);

      // Note: don't add more logic here. Instead, create a new method
      // to handle what you need, possibly with a dedicated class to abstract it.

      if (!this._selectionControls.isShown()) {
        this._isTransformControlsHovered = false;
      } else if (
        this._previousCursorX !== inputManager.getMouseX() ||
        this._previousCursorY !== inputManager.getMouseY()
      ) {
        this._isTransformControlsHovered = this._selectionControls.isHovered();
      }

      this._capturedLeftMouseButton.update(inputManager);
      this._handleTransformControlsMode();
      this._handleCameraMovement();
      if (!this._isSelectionHidden) {
        this._selectionControls.step();
      }
      this._updateSelectionBox();
      this._handleSelection({ objectUnderCursor });
      this._updateSelectionOutline({ objectUnderCursor });
      this._updateHiddenInstanceMarkers();
      // Custom objects only update their position at the end of the frame
      // because they don't override position setters like built-in objects do.
      // Since the instance position is not yet set when `onCreated` is called,
      // they will be at (0; 0; 0) during the 1st step.
      // When they are selected and `switchToSceneOrVariant` has just been
      // called, it avoid to put the control at (0; 0; 0).
      if (!this._isFirstFrame && !this._isSelectionHidden) {
        this._selectionControls.update();
      }
      this._updateInnerAreaOutline();
      this._updateWindowMaskOutline();
      this._handleContextMenu();
      this._handleShortcuts();

      const domElementContainer = this._runtimeGame
        .getRenderer()
        .getDomElementContainer();
      if (domElementContainer) {
        this._toolbar.render(domElementContainer);
        this._cursorPositionStatus.render(
          domElementContainer,
          this.getEditorMode() === '2d-editor' &&
            inputManager.isMouseInsideCanvas()
            ? this._getProjectedCursor()
            : null
        );
      }

      // Prepare state of the mouse/cursor for the next frame.
      this._previousCursorX = inputManager.getMouseX();
      this._previousCursorY = inputManager.getMouseY();
      // Tools capture the button again at each frame if they still need it.
      this._isLeftMouseButtonCaptured = false;
      this._isCustomEditorCapturingInputs = false;

      const editedInstanceContainer = this.getEditedInstanceContainer();
      if (this._currentScene && editedInstanceContainer) {
        // Only the edited container: when a variant is edited, updating the
        // scene would update its custom object, which steps the behaviors of
        // the edited instances (like anchors) and moves them.
        editedInstanceContainer._updateObjectsForInGameEditor();
        for (let i = 0; i < gdjs.callbacksInGameEditorPostStep.length; ++i) {
          try {
            gdjs.callbacksInGameEditorPostStep[i](this);
          } catch (error) {
            this._runtimeGame.reportInGameEditorExtensionError(error, {
              phase: 'editorCallback',
            });
          }
        }
        this._snapLinesToScreenPixels();
        this._currentScene.render(renderOptions);
      }
      this._renderExtensionToolbars(domElementContainer);

      this._isFirstFrame = false;
    }

    /**
     * In the 2D editor, move the lines of the editor (the frames of the game,
     * the grid, the selection) on the pixels of the screen, so that they are
     * sharp and all have the same thickness.
     */
    private _snapLinesToScreenPixels(): void {
      const threeRenderer = this._runtimeGame.getRenderer().getThreeRenderer();
      const topVisibleLayer = this.getTopVisibleLayer();
      const threeCamera = topVisibleLayer
        ? topVisibleLayer.getRenderer().getThreeCamera()
        : null;
      if (
        this.getEditorMode() !== '2d-editor' ||
        !threeRenderer ||
        !threeCamera
      ) {
        this._screenPixelsLinesSnapper.restoreAll();
        return;
      }
      // All the layers have the same camera in the 2D editor.
      const rootObjects: Array<THREE.Object3D> = [];
      if (this._threeInnerArea) {
        rootObjects.push(this._threeInnerArea);
      }
      if (this._threeWindowMask) {
        rootObjects.push(this._threeWindowMask);
      }
      // The lines of an isometric grid are slanted.
      if (this._editorGrid.gridType === 'rectangular') {
        rootObjects.push(this._editorGrid.gridGroup);
      }
      this._selectionBoxes.forEach((selectionBox) => {
        if (selectionBox instanceof ObjectSelectionBoxHelper2D) {
          rootObjects.push(selectionBox.area);
        }
      });
      if (this._selectionControls.isShown()) {
        rootObjects.push(this._selectionControls2D.getThreeObject());
      }
      const pixelRatio = threeRenderer.getPixelRatio();
      this._screenPixelsLinesSnapper.snap(
        rootObjects,
        threeCamera,
        // Three.js rounds the size of the viewport in pixels of the screen.
        Math.round(this._runtimeGame.getGameResolutionWidth() * pixelRatio),
        Math.round(this._runtimeGame.getGameResolutionHeight() * pixelRatio),
        // The circle of the rotation handle would be distorted.
        (object) => object instanceof ThreeCircle
      );
    }

    _getEditorCamera(): EditorCamera {
      return this._editorCamera;
    }
  }

  /**
   * Display the cursor position in the scene, like the legacy 2D editor,
   * to help measuring distances.
   */
  class CursorPositionStatus {
    private _element: HTMLDivElement | null = null;
    private _displayedText = '';

    render(parent: HTMLElement, cursorPosition: FloatPoint | null) {
      if (!this._element || this._element.parentElement !== parent) {
        if (this._element) this._element.remove();
        const element = document.createElement('div');
        element.style.cssText = [
          'position: fixed',
          'right: calc(var(--in-game-editor-visible-area-right, 0%) + 15px)',
          'bottom: calc(var(--in-game-editor-visible-area-bottom, 0%) + 15px)',
          'color: #ddd',
          "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen-Sans, Ubuntu, 'Helvetica Neue', Helvetica, sans-serif",
          'font-size: 14px',
          'font-weight: 600',
          // Readable over any scene content.
          'text-shadow: 0 0 2px #000, 0 0 2px #000, 0 0 2px #000, 0 0 4px #000',
          'letter-spacing: 0.5px',
          // Same width for all digits, so the text does not jitter.
          'font-variant-numeric: tabular-nums',
          'white-space: pre',
          'pointer-events: none',
          'user-select: none',
        ].join(';');
        parent.appendChild(element);
        this._element = element;
        this._displayedText = '';
      }

      const text = cursorPosition
        ? `X ${cursorPosition[0].toFixed(0)}   Y ${cursorPosition[1].toFixed(0)}`
        : '';
      if (text !== this._displayedText) {
        this._displayedText = text;
        this._element.textContent = text;
        this._element.style.display = text ? 'block' : 'none';
      }
    }
  }

  class Toolbar {
    private _renderedElements: {
      container: HTMLDivElement;
      moveButton: HTMLButtonElement;
      rotateButton: HTMLButtonElement;
      scaleButton: HTMLButtonElement;
      freeCameraButton: HTMLButtonElement;
      orbitCameraButton: HTMLButtonElement;
    } | null = null;
    private _parent: HTMLElement | null = null;
    private _getTransformControlsMode: () => 'translate' | 'rotate' | 'scale';
    private _setTransformControlsMode: (
      mode: 'translate' | 'rotate' | 'scale'
    ) => void;
    private _focusOnSelection: () => void;
    private _switchToFreeCamera: () => void;
    private _switchToOrbitCamera: () => void;
    private _isFreeCamera: () => boolean;
    private _getSvgIconUrl: (iconName: string) => string;
    private _hasSelectionControlsShown: () => boolean;
    private _getEditorMode: () => '3d-editor' | '2d-editor';

    private addOrUpdateToolbarStyle() {
      const id = 'InGameEditor-Toolbar-Style';

      let styleElement = document.getElementById(id);
      if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = 'InGameEditor-Toolbar-Style';
        document.head.appendChild(styleElement);
      }

      styleElement.textContent = `
        .InGameEditor-Toolbar-Centering-Container {
          position: fixed;
          left: var(--in-game-editor-visible-area-left, 0%);
          right: var(--in-game-editor-visible-area-right, 0%);
          top: var(--in-game-editor-visible-area-top, 0%);
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: center;
          pointer-events: none;

          transition: transform 0.1s ease-in-out;
        }
        .InGameEditor-Extension-Toolbars-Container {
          position: fixed;
          left: var(--in-game-editor-visible-area-left, 0%);
          right: var(--in-game-editor-visible-area-right, 0%);
          top: calc(var(--in-game-editor-visible-area-top, 0%) + 36px);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          pointer-events: none;
        }
        .InGameEditor-Toolbar-Container {
          position: relative;
          pointer-events: all;
          display: flex;
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          max-width: calc(100% - 16px);
          box-sizing: border-box;
          top: 2px;
          border-radius: 3px;
          padding: 4px;
          gap: 6px;
        }
        .InGameEditor-Toolbar-Group {
          display: flex;
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }
        .InGameEditor-Toolbar-Container-Background {
          position: absolute;
          inset: 0;
          background-color: var(--in-game-editor-theme-toolbar-background-color);
          opacity: 0.5;
          border-radius: 3px;
          z-index: -1;
        }
        .InGameEditor-Toolbar-Button {
          width: 24px;
          height: 24px;
          border-radius: 4px;
          border: none;
          padding: 0;
          border-width: 0;
          display: flex;
          align-items: center;
          justify-content: center;

          background-color: transparent;
        }
        .InGameEditor-Toolbar-Button-Icon {
          width: 20px;
          height: 20px;
          display:inline-block;
          background-color: var(--in-game-editor-theme-text-color-primary);
        }
        .InGameEditor-Toolbar-Button:hover:not(.InGameEditor-Toolbar-Button-Active):not(.InGameEditor-Toolbar-Button-Disabled) {
          background-color: rgba(255, 255, 255, 0.08);
        }
        .InGameEditor-Toolbar-Button-Active {
          background-color: var(--in-game-editor-theme-icon-button-selected-background-color);
        }
        .InGameEditor-Toolbar-Button-Active .InGameEditor-Toolbar-Button-Icon {
          background-color: var(--in-game-editor-theme-icon-button-selected-color);
        }
        .InGameEditor-Toolbar-Divider {
          width: 1px;
          height: 24px;
          background-color: var(--in-game-editor-theme-toolbar-separator-color);
        }
        .InGameEditor-Toolbar-Button-Color {
          width: 16px;
          height: 16px;
          border-radius: 50%;
        }
        .InGameEditor-Toolbar-Slider-Container {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .InGameEditor-Toolbar-Slider-Container .InGameEditor-Toolbar-Button-Icon {
          width: 16px;
          height: 16px;
        }
        .InGameEditor-Toolbar-Slider {
          width: 80px;
          accent-color: var(--in-game-editor-theme-icon-button-selected-background-color);
        }
        .InGameEditor-Toolbar-Color {
          width: 24px;
          height: 24px;
          padding: 0;
          border: none;
          border-radius: 4px;
          background-color: transparent;
          cursor: pointer;
        }
        .InGameEditor-Toolbar-Color::-webkit-color-swatch-wrapper {
          padding: 3px;
        }
        .InGameEditor-Toolbar-Color::-webkit-color-swatch {
          border: 1px solid var(--in-game-editor-theme-toolbar-separator-color);
          border-radius: 50%;
        }
        .InGameEditor-Toolbar-Color::-moz-color-swatch {
          border: 1px solid var(--in-game-editor-theme-toolbar-separator-color);
          border-radius: 50%;
        }
      `;
    }

    constructor({
      getTransformControlsMode,
      setTransformControlsMode,
      focusOnSelection,
      switchToFreeCamera,
      switchToOrbitCamera,
      isFreeCamera,
      getSvgIconUrl,
      hasSelectionControlsShown,
      getEditorMode,
    }: {
      getTransformControlsMode: () => 'translate' | 'rotate' | 'scale';
      setTransformControlsMode: (
        mode: 'translate' | 'rotate' | 'scale'
      ) => void;
      focusOnSelection: () => void;
      switchToFreeCamera: () => void;
      switchToOrbitCamera: () => void;
      isFreeCamera: () => boolean;
      getSvgIconUrl: (iconName: string) => string;
      hasSelectionControlsShown: () => boolean;
      getEditorMode: () => '3d-editor' | '2d-editor';
    }) {
      this._getTransformControlsMode = getTransformControlsMode;
      this._setTransformControlsMode = setTransformControlsMode;
      this._focusOnSelection = focusOnSelection;
      this._switchToFreeCamera = switchToFreeCamera;
      this._switchToOrbitCamera = switchToOrbitCamera;
      this._isFreeCamera = isFreeCamera;
      this._getSvgIconUrl = getSvgIconUrl;
      this._hasSelectionControlsShown = hasSelectionControlsShown;
      this._getEditorMode = getEditorMode;

      this.addOrUpdateToolbarStyle();
    }

    render(parent: HTMLElement) {
      if (this._renderedElements && this._parent !== parent) {
        this._renderedElements.container.remove();
        this._renderedElements = null;
      }
      this._parent = parent;

      const makeIcon = ({ svgIconUrl }: { svgIconUrl: string }) => (
        <span
          class="InGameEditor-Toolbar-Button-Icon"
          style={{
            '-webkit-mask': `url('${svgIconUrl}') center/contain no-repeat`,
            mask: `url('${svgIconUrl}') center/contain no-repeat`,
          }}
        ></span>
      );

      if (!this._renderedElements) {
        const container = (
          <div class="InGameEditor-Toolbar-Centering-Container">
            <div class="InGameEditor-Toolbar-Container">
              <div class="InGameEditor-Toolbar-Container-Background" />
              <button
                class="InGameEditor-Toolbar-Button"
                id="free-camera-button"
                onClick={this._switchToFreeCamera}
                title="Free camera mode"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl(
                    'InGameEditor-FreeCameraIcon'
                  ),
                })}
              </button>
              <button
                class="InGameEditor-Toolbar-Button"
                id="orbit-camera-button"
                onClick={this._switchToOrbitCamera}
                title="Orbit camera mode"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl(
                    'InGameEditor-OrbitCameraIcon'
                  ),
                })}
              </button>
              <div class="InGameEditor-Toolbar-Divider" />
              <button
                class="InGameEditor-Toolbar-Button"
                id="move-button"
                onClick={() => this._setTransformControlsMode('translate')}
                title="Move (translate) selection (1)"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl('InGameEditor-MoveIcon'),
                })}
              </button>
              <button
                class="InGameEditor-Toolbar-Button"
                id="rotate-button"
                onClick={() => this._setTransformControlsMode('rotate')}
                title="Rotate selection (2)"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl('InGameEditor-RotateIcon'),
                })}
              </button>
              <button
                class="InGameEditor-Toolbar-Button"
                id="scale-button"
                onClick={() => this._setTransformControlsMode('scale')}
                title="Resize selection (3)"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl('InGameEditor-ResizeIcon'),
                })}
              </button>
              <div class="InGameEditor-Toolbar-Divider" />
              <button
                class="InGameEditor-Toolbar-Button"
                id="focus-button"
                onClick={this._focusOnSelection}
                title="Focus on selection (F)"
              >
                {makeIcon({
                  svgIconUrl: this._getSvgIconUrl('InGameEditor-FocusIcon'),
                })}
              </button>
            </div>
          </div>
        );
        this._parent.appendChild(container);

        this._renderedElements = {
          container,
          moveButton: container.querySelector('#move-button')!,
          rotateButton: container.querySelector('#rotate-button')!,
          scaleButton: container.querySelector('#scale-button')!,
          freeCameraButton: container.querySelector('#free-camera-button')!,
          orbitCameraButton: container.querySelector('#orbit-camera-button')!,
        };
      }

      const displayed =
        this._hasSelectionControlsShown() &&
        this._getEditorMode() !== '2d-editor';

      this._renderedElements.container.tabIndex = displayed ? 0 : -1;
      this._renderedElements.container.style.transform = displayed
        ? 'translateY(0)'
        : 'translateY(-50px)';

      const transformControlsMode = this._getTransformControlsMode();
      this._renderedElements.freeCameraButton.classList.toggle(
        'InGameEditor-Toolbar-Button-Active',
        this._isFreeCamera()
      );
      this._renderedElements.orbitCameraButton.classList.toggle(
        'InGameEditor-Toolbar-Button-Active',
        !this._isFreeCamera()
      );
      this._renderedElements.moveButton.classList.toggle(
        'InGameEditor-Toolbar-Button-Active',
        transformControlsMode === 'translate'
      );
      this._renderedElements.rotateButton.classList.toggle(
        'InGameEditor-Toolbar-Button-Active',
        transformControlsMode === 'rotate'
      );
      this._renderedElements.scaleButton.classList.toggle(
        'InGameEditor-Toolbar-Button-Active',
        transformControlsMode === 'scale'
      );
    }
  }

  /**
   * Show an icon (drawn with the color of texts), a color, or nothing.
   */
  const updateToolbarIcon = (
    element: HTMLElement,
    iconUrl: string | undefined,
    color?: string
  ) => {
    const mask =
      iconUrl && !color ? `url('${iconUrl}') center/contain no-repeat` : '';
    element.className = color
      ? 'InGameEditor-Toolbar-Button-Color'
      : 'InGameEditor-Toolbar-Button-Icon';
    element.style.display = iconUrl || color ? '' : 'none';
    element.style.backgroundColor = color || '';
    element.style.setProperty('-webkit-mask', mask);
    element.style.setProperty('mask', mask);
  };

  /**
   * A toolbar of an extension, below the editor toolbar.
   */
  class ExtensionToolbar {
    private _container: HTMLElement | null = null;
    private _itemElements: Array<HTMLElement> = [];
    private _items: Array<InGameEditorToolbarItem> = [];
    private _itemsLayout = '';
    private _onInteraction: () => void;
    private _onItemError: (error: unknown) => void;

    constructor(
      onInteraction: () => void,
      onItemError: (error: unknown) => void
    ) {
      this._onInteraction = onInteraction;
      this._onItemError = onItemError;
    }

    render(
      parent: HTMLElement,
      items: Array<InGameEditorToolbarItem>,
      toolbarIndex: integer
    ) {
      this._items = items;
      const itemsLayout = items.map((item) => item.type + item.id).join(',');
      let container = this._container;
      if (
        !container ||
        container.parentElement !== parent ||
        itemsLayout !== this._itemsLayout
      ) {
        this.remove();
        this._itemsLayout = itemsLayout;
        container = this._createContainer(items);
        this._container = container;
      }
      if (parent.children[toolbarIndex] !== container) {
        parent.insertBefore(container, parent.children[toolbarIndex] || null);
      }

      items.forEach((item, index) => {
        const element = this._itemElements[index];
        if (item.type === 'button') {
          element.title = item.tooltip;
          element.classList.toggle(
            'InGameEditor-Toolbar-Button-Active',
            !!item.isActive
          );
          updateToolbarIcon(
            element.firstElementChild as HTMLElement,
            item.iconUrl,
            item.color
          );
        } else if (item.type === 'slider') {
          element.title = item.tooltip;
          updateToolbarIcon(
            element.firstElementChild as HTMLElement,
            item.iconUrl
          );
          const slider = element.lastElementChild as HTMLInputElement;
          slider.min = '' + item.min;
          slider.max = '' + item.max;
          if (document.activeElement !== slider) {
            slider.value = '' + item.value;
          }
        } else if (item.type === 'color') {
          const colorInput = element as HTMLInputElement;
          colorInput.title = item.tooltip;
          if (document.activeElement !== colorInput) {
            colorInput.value = item.value;
          }
        }
      });
    }

    private _createContainer(
      items: Array<InGameEditorToolbarItem>
    ): HTMLElement {
      this._itemElements = items.map((item, index) =>
        this._createItemElement(item, index)
      );
      // Items between dividers stay on the same row.
      const groupsAndDividers: Array<HTMLElement> = [];
      let group: HTMLElement | null = null;
      items.forEach((item, index) => {
        const element = this._itemElements[index];
        if (item.type === 'divider') {
          groupsAndDividers.push(element);
          group = null;
          return;
        }
        if (!group) {
          group = document.createElement('div');
          group.className = 'InGameEditor-Toolbar-Group';
          groupsAndDividers.push(group);
        }
        group.appendChild(element);
      });
      return (
        <div class="InGameEditor-Toolbar-Container">
          <div class="InGameEditor-Toolbar-Container-Background" />
          {groupsAndDividers}
        </div>
      );
    }

    private _createItemElement(
      item: InGameEditorToolbarItem,
      index: integer
    ): HTMLElement {
      if (item.type === 'divider') {
        return <div class="InGameEditor-Toolbar-Divider" />;
      }
      if (item.type === 'color') {
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'InGameEditor-Toolbar-Color';
        colorInput.addEventListener('input', () => {
          this._onInteraction();
          const currentItem = this._items[index];
          if (currentItem.type === 'color') {
            try {
              currentItem.onChange(colorInput.value);
            } catch (error) {
              this._onItemError(error);
            }
          }
        });
        // A focused element would receive the keyboard shortcuts of the editor.
        colorInput.addEventListener('change', () => colorInput.blur());
        return colorInput;
      }
      if (item.type === 'slider') {
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'InGameEditor-Toolbar-Slider';
        slider.step = 'any';
        slider.addEventListener('input', () => {
          this._onInteraction();
          const currentItem = this._items[index];
          if (currentItem.type === 'slider') {
            try {
              currentItem.onChange(Number(slider.value));
            } catch (error) {
              this._onItemError(error);
            }
          }
        });
        // A focused element would receive the keyboard shortcuts of the editor.
        slider.addEventListener('pointerup', () => slider.blur());
        return (
          <div class="InGameEditor-Toolbar-Slider-Container">
            <span />
            {slider}
          </div>
        );
      }
      const button = (
        <button
          class="InGameEditor-Toolbar-Button"
          onClick={() => {
            this._onInteraction();
            const currentItem = this._items[index];
            if (currentItem.type === 'button') {
              try {
                currentItem.onClick();
              } catch (error) {
                this._onItemError(error);
              }
            }
          }}
        >
          <span />
        </button>
      );
      button.addEventListener('mousedown', (event) => event.preventDefault());
      return button;
    }

    remove() {
      if (this._container) this._container.remove();
      this._container = null;
    }
  }

  class CursorButtonWatcher {
    private mouseButton: integer;
    private wasMouseButtonPressed = false;
    private _isMouseButtonJustPressed = false;
    private pressedButtonTime = 0;
    private deltaX = 0;
    private deltaY = 0;
    /** The farthest the cursor went from where the button was pressed. */
    private maxDistanceSquared = 0;
    private lastCursorX: float = 0;
    private lastCursorY: float = 0;
    private _hasHadMultipleTouches = false;

    constructor(mouseButton: integer) {
      this.mouseButton = mouseButton;
    }

    step(editor: gdjs.InGameEditor) {
      const game = editor.getRuntimeGame();
      const inputManager = game.getInputManager();
      const renderer = game.getRenderer();

      const isMouseButtonPressed = inputManager.isMouseButtonPressed(
        this.mouseButton
      );
      const isMouseButtonReleased = inputManager.isMouseButtonReleased(
        this.mouseButton
      );
      const cursorX = inputManager.getCursorX();
      const cursorY = inputManager.getCursorY();
      const touchCount = getCurrentTouchIdentifiers(inputManager).length;

      this._isMouseButtonJustPressed =
        isMouseButtonPressed && !this.wasMouseButtonPressed;

      if (touchCount >= 2) {
        this._hasHadMultipleTouches = true;
      }
      if (isMouseButtonPressed) {
        if (!this.wasMouseButtonPressed) {
          this.pressedButtonTime = Date.now();
        }
        if (renderer.isPointerLocked()) {
          this.deltaX += inputManager.getMouseMovementX();
          this.deltaY += inputManager.getMouseMovementY();
        } else if (this.wasMouseButtonPressed) {
          // A finger moves the cursor where it touches in the frame it presses
          // the button: this jump is not a move.
          this.deltaX += cursorX - this.lastCursorX;
          this.deltaY += cursorY - this.lastCursorY;
        }
        this.maxDistanceSquared = Math.max(
          this.maxDistanceSquared,
          this.deltaX * this.deltaX + this.deltaY * this.deltaY
        );
      } else if (!isMouseButtonReleased) {
        // Let callers run checks at released.
        this.pressedButtonTime = 0;
        this.deltaX = 0;
        this.deltaY = 0;
        this.maxDistanceSquared = 0;
        // Each finger lifted releases the button: the gesture only ends
        // when the last one is lifted.
        if (touchCount === 0) {
          this._hasHadMultipleTouches = false;
        }
      }

      this.wasMouseButtonPressed = isMouseButtonPressed;
      this.lastCursorX = cursorX;
      this.lastCursorY = cursorY;
    }

    hasCursorStayedStillWhilePressed({
      toleranceRadius,
    }: {
      toleranceRadius: float;
    }) {
      // Fingers moving the view are not a click, even when they come back
      // where they started.
      return (
        !this._hasHadMultipleTouches &&
        this.maxDistanceSquared <= toleranceRadius * toleranceRadius
      );
    }

    // TODO Should it also check `isCapturedLeftMouseButtonPressed`?
    isMouseButtonJustPressed() {
      return this._isMouseButtonJustPressed;
    }

    getPressedDuration() {
      return this.pressedButtonTime ? Date.now() - this.pressedButtonTime : 0;
    }
  }

  /**
   * Return the number of pixels of the screen for a pixel of the game
   * resolution (the scale factor of the screen, like 1.25 for 125%).
   */
  const getScreenPixelRatio = (runtimeGame: gdjs.RuntimeGame): float => {
    const threeRenderer = runtimeGame.getRenderer().getThreeRenderer();
    if (threeRenderer) {
      return threeRenderer.getPixelRatio();
    }
    const pixiRenderer = runtimeGame.getRenderer().getPIXIRenderer();
    return pixiRenderer ? pixiRenderer.resolution : 1;
  };

  /**
   * Return the camera center moved by less than a pixel of the screen, so
   * that the origin of the scene falls on a pixel of the screen (like the 2D
   * editor of Godot). Otherwise, the pixels of the scene start between two
   * pixels of the screen, which blurs sprites when they are shown at their size.
   *
   * @param cameraCenter The camera center on an axis, in the scene.
   * @param cameraZoom The camera zoom.
   * @param viewportSize The size of the game resolution on this axis.
   * @param pixelRatio The number of pixels of the screen for a pixel of the
   * game resolution.
   */
  const getCameraCenterOnScreenPixels = (
    cameraCenter: float,
    cameraZoom: float,
    viewportSize: float,
    pixelRatio: float
  ): float => {
    // Three.js rounds the size of the viewport in pixels of the screen.
    const viewportSizeOnScreen = Math.round(viewportSize * pixelRatio);
    if (viewportSizeOnScreen === 0 || cameraZoom === 0) {
      return cameraCenter;
    }
    const screenPixelsPerScenePixel =
      (cameraZoom * viewportSizeOnScreen) / viewportSize;
    const sceneOriginOnScreen =
      viewportSizeOnScreen / 2 - cameraCenter * screenPixelsPerScenePixel;
    return (
      (viewportSizeOnScreen / 2 - Math.round(sceneOriginOnScreen)) /
      screenPixelsPerScenePixel
    );
  };

  /**
   * The distance, in pixels of the screen, under which a vertex just before
   * the edge of a pixel is considered on this edge.
   */
  const pixelEdgeTolerance = 0.01;

  /**
   * Move the vertices of the lines of the editor on the centers of the pixels
   * of the screen, like the 2D editor of Godot does for its grid and its
   * selection. WebGL lines are one pixel wide: a line between two pixels of
   * the screen is spread on both, fainter and blurry.
   *
   * Only use it for lines along the axes of the screen: the ends of a slanted
   * line would be moved by up to half a pixel, changing its angle.
   *
   * The positions set by the editor are kept, to snap again from them at each
   * frame and to restore them when the lines are not snapped anymore.
   */
  class ScreenPixelsLinesSnapper {
    private _snappedLines = new Map<
      THREE.LineSegments,
      {
        positionAttribute: THREE.BufferAttribute;
        originalPositions: Float32Array;
        snappedVersion: integer;
      }
    >();
    private _linesSnappedThisFrame = new Set<THREE.LineSegments>();
    private _vertex = new THREE.Vector3();
    private _inverseMatrixWorld = new THREE.Matrix4();

    /**
     * Snap the lines found in the given objects (and their children), except
     * in the objects for which `shouldSkip` returns true. Lines that were
     * snapped at the previous call but not at this one are restored.
     */
    snap(
      rootObjects: Array<THREE.Object3D>,
      camera: THREE.Camera,
      viewportWidthOnScreen: integer,
      viewportHeightOnScreen: integer,
      shouldSkip: (object: THREE.Object3D) => boolean
    ): void {
      camera.updateMatrixWorld();
      this._linesSnappedThisFrame.clear();
      const snapObject = (object: THREE.Object3D) => {
        if (!object.visible || shouldSkip(object)) {
          return;
        }
        if (object instanceof THREE.LineSegments) {
          this._snapLines(
            object,
            camera,
            viewportWidthOnScreen,
            viewportHeightOnScreen
          );
        }
        for (const child of object.children) {
          snapObject(child);
        }
      };
      for (const rootObject of rootObjects) {
        rootObject.updateWorldMatrix(true, true);
        snapObject(rootObject);
      }
      this._snappedLines.forEach((snappedLine, lines) => {
        if (!this._linesSnappedThisFrame.has(lines)) {
          this._restoreLines(lines);
        }
      });
    }

    /**
     * Restore the positions of all the lines snapped before.
     */
    restoreAll(): void {
      this._snappedLines.forEach((snappedLine, lines) => {
        this._restoreLines(lines);
      });
    }

    private _snapLines(
      lines: THREE.LineSegments,
      camera: THREE.Camera,
      viewportWidthOnScreen: integer,
      viewportHeightOnScreen: integer
    ): void {
      const positionAttribute = lines.geometry.getAttribute('position');
      if (
        !(positionAttribute instanceof THREE.BufferAttribute) ||
        lines.matrixWorld.determinant() === 0
      ) {
        return;
      }
      let snappedLine = this._snappedLines.get(lines);
      if (
        !snappedLine ||
        snappedLine.positionAttribute !== positionAttribute ||
        snappedLine.snappedVersion !== positionAttribute.version
      ) {
        // The positions were set by the editor since the last snapping.
        snappedLine = {
          positionAttribute,
          originalPositions: Float32Array.from(positionAttribute.array),
          snappedVersion: -1,
        };
        this._snappedLines.set(lines, snappedLine);
      }
      this._linesSnappedThisFrame.add(lines);

      const { originalPositions } = snappedLine;
      const vertex = this._vertex;
      const inverseMatrixWorld = this._inverseMatrixWorld
        .copy(lines.matrixWorld)
        .invert();
      const snapOnPixelCenter = (
        normalizedPosition: float,
        sizeOnScreen: integer
      ) =>
        ((Math.floor(
          ((normalizedPosition + 1) / 2) * sizeOnScreen +
            // The camera puts the origin of the scene on the edge of a pixel:
            // without this, the vertices of a line on this edge could fall on
            // both sides because of rounding errors, drawing it twice.
            pixelEdgeTolerance
        ) +
          0.5) /
          sizeOnScreen) *
          2 -
        1;
      for (
        let vertexIndex = 0;
        vertexIndex < originalPositions.length / 3;
        vertexIndex++
      ) {
        vertex
          .set(
            originalPositions[vertexIndex * 3],
            originalPositions[vertexIndex * 3 + 1],
            originalPositions[vertexIndex * 3 + 2]
          )
          .applyMatrix4(lines.matrixWorld)
          .project(camera);
        vertex.x = snapOnPixelCenter(vertex.x, viewportWidthOnScreen);
        vertex.y = snapOnPixelCenter(vertex.y, viewportHeightOnScreen);
        // The depth is kept, so the vertex stays at the same distance from
        // the camera.
        vertex.unproject(camera).applyMatrix4(inverseMatrixWorld);
        positionAttribute.setXYZ(vertexIndex, vertex.x, vertex.y, vertex.z);
      }
      positionAttribute.needsUpdate = true;
      snappedLine.snappedVersion = positionAttribute.version;
    }

    private _restoreLines(lines: THREE.LineSegments): void {
      const snappedLine = this._snappedLines.get(lines);
      if (!snappedLine) {
        return;
      }
      this._snappedLines.delete(lines);
      const { positionAttribute, originalPositions } = snappedLine;
      if (positionAttribute.version !== snappedLine.snappedVersion) {
        // The positions were set by the editor since the last snapping.
        return;
      }
      (positionAttribute.array as Float32Array).set(originalPositions);
      positionAttribute.needsUpdate = true;
    }
  }

  class EditorGrid {
    editor: gdjs.InGameEditor;
    gridHelper: THREE.GridHelper;
    gridGroup: THREE.Group;
    isVisible = true;
    normal: 'Z' | 'Y' | 'X' = 'Z';
    position = new THREE.Vector3();
    divisionsCount = 10;
    editorMode: '3d-editor' | '2d-editor' = '2d-editor';

    isForcefullyHidden = true;
    gridWidth: float = 32;
    gridHeight: float = 32;
    gridDepth: float = 32;
    gridOffsetX: float = 0;
    gridOffsetY: float = 0;
    gridOffsetZ: float = 0;
    gridColor: integer = 0;
    gridAlpha: float = 1;
    isSnappingEnabledByDefault = false;
    gridType: 'rectangular' | 'isometric' = 'rectangular';
    threeScene: THREE.Scene | null = null;

    constructor(editor: gdjs.InGameEditor) {
      this.editor = editor;
      this.gridHelper = new THREE.GridHelper();
      this.gridGroup = new THREE.Group();
    }

    setSettings(instancesEditorSettings: InstancesEditorSettings): void {
      this.isForcefullyHidden = !instancesEditorSettings.grid;
      this.gridWidth = instancesEditorSettings.gridWidth || 32;
      this.gridHeight = instancesEditorSettings.gridHeight || 32;
      this.gridDepth =
        instancesEditorSettings.gridDepth === undefined
          ? 32
          : instancesEditorSettings.gridDepth;
      this.gridOffsetX = instancesEditorSettings.gridOffsetX || 0;
      this.gridOffsetY = instancesEditorSettings.gridOffsetY || 0;
      this.gridOffsetZ = instancesEditorSettings.gridOffsetZ || 0;
      this.gridColor = instancesEditorSettings.gridColor || 0;
      this.gridAlpha = instancesEditorSettings.gridAlpha || 0.5;
      this.isSnappingEnabledByDefault = !!instancesEditorSettings.snap;
      this.gridType = instancesEditorSettings.gridType || 'rectangular';
      this.divisionsCount = 10;
      this.editorMode = this.editor.getEditorMode();
      this.rebuildGrid();
    }

    setDivisionsCount(divisionsCount: integer): void {
      // Make sure the there is a line at the center.
      divisionsCount = Math.ceil(divisionsCount / 2) * 2;
      if (this.gridType === 'isometric') {
        // Make sure the there is NOT a line at the center.
        divisionsCount++;
      }
      if (this.divisionsCount === divisionsCount) {
        return;
      }
      this.divisionsCount = divisionsCount;
      this.rebuildGrid();
    }

    private rebuildGrid(): void {
      this.gridHelper.removeFromParent();
      this.gridHelper.dispose();
      this.gridHelper = new THREE.GridHelper(
        this.divisionsCount,
        this.divisionsCount,
        this.gridColor,
        this.gridColor
      );
      this.gridHelper.material.transparent = true;
      this.gridHelper.material.opacity = this.gridAlpha;
      this.gridHelper.material.fog = false;
      if (this.editorMode === '2d-editor') {
        this.gridHelper.material.depthTest = false;
        this.gridHelper.renderOrder = Number.MAX_SAFE_INTEGER;
        if (this.gridType === 'isometric') {
          this.gridHelper.rotation.y = Math.PI / 4;
          // Make the losange stretches into a 1x1 square.
          const scale = Math.sqrt(2) / 2;
          this.gridHelper.scale.set(scale, 1, scale);
        }
      } else {
        this.gridHelper.material.depthTest = true;
        this.gridHelper.renderOrder = 0;
      }
      this.gridHelper.rotation.order = 'ZYX';
      this.gridGroup.clear();
      this.gridGroup.add(this.gridHelper);
      this.gridGroup.rotation.order = 'ZYX';
      this.updateVisibility();
      this.updateLocation();
      if (this.threeScene) {
        this.threeScene.add(this.gridGroup);
      }
    }

    private updateLocation() {
      const { gridWidth, gridHeight, gridDepth } = this;
      const { x, y, z } = this.position;
      if (this.normal === 'X') {
        this.gridGroup.rotation.set(0, 0, Math.PI / 2);
        this.gridGroup.scale.set(gridWidth, 1, gridDepth || 0);
        this.gridGroup.position.set(
          x,
          this.getSnappedY(y),
          this.getSnappedZ(z)
        );
      } else if (this.normal === 'Y') {
        this.gridGroup.rotation.set(0, 0, 0);
        this.gridGroup.scale.set(gridHeight, 1, gridDepth || 0);
        this.gridGroup.position.set(
          this.getSnappedX(x),
          y,
          this.getSnappedZ(z)
        );
      } else {
        this.gridGroup.rotation.set(Math.PI / 2, 0, 0);
        this.gridGroup.scale.set(gridWidth, 1, gridHeight);
        this.gridGroup.position.set(
          this.getSnappedX(x),
          this.getSnappedY(y),
          z
        );
      }
    }

    setTreeScene(threeScene: THREE.Scene): void {
      this.threeScene = threeScene;
      this.gridGroup.removeFromParent();
      threeScene.add(this.gridGroup);
    }

    setVisible(isVisible: boolean): void {
      this.isVisible = isVisible;
      this.updateVisibility();
    }

    private updateVisibility(): void {
      this.gridHelper.visible = this.isVisible && !this.isForcefullyHidden;
    }

    setNormal(normal: 'X' | 'Y' | 'Z') {
      this.normal = normal;
      if (this.normal === 'X') {
        this.gridGroup.rotation.set(0, 0, Math.PI / 2);
      } else if (this.normal === 'Y') {
        this.gridGroup.rotation.set(0, 0, 0);
      } else {
        this.gridGroup.rotation.set(Math.PI / 2, 0, 0);
      }
      this.updateLocation();
    }

    setPosition(x: float, y: float, z: float): void {
      this.position.set(x, y, z);
      this.updateLocation();
    }

    getSnappedX(x: float): float {
      const { gridWidth, gridOffsetX } = this;
      return snap(x, gridWidth, gridOffsetX);
    }

    getSnappedY(y: float): float {
      const { gridHeight, gridOffsetY } = this;
      return snap(y, gridHeight, gridOffsetY);
    }

    getSnappedZ(z: float): float {
      const { gridDepth, gridOffsetZ } = this;
      return snap(z, gridDepth || 0, gridOffsetZ);
    }

    isSnappingEnabled(
      inputManager: gdjs.InputManager,
      considerAltPressed?: boolean
    ): boolean {
      const altPressed =
        considerAltPressed === undefined
          ? isAltPressed(inputManager)
          : considerAltPressed;
      return this.isSnappingEnabledByDefault !== altPressed;
    }

    roundPositionToGrid(
      pos: [number, number],
      noGridSnap: boolean = false
    ): [number, number] {
      const newPos = pos;

      if (
        !this.isForcefullyHidden &&
        this.isSnappingEnabledByDefault &&
        !noGridSnap
      ) {
        this.roundPosition(
          newPos,
          this.gridWidth,
          this.gridHeight,
          this.gridOffsetX,
          this.gridOffsetY,
          this.gridType
        );
      } else {
        // Without a grid, the position is still rounded to the nearest pixel.
        // The size of the instance (or selection of instances) might not be round,
        // so the magnet corner is still relevant.
        newPos[0] = Math.round(newPos[0]);
        newPos[1] = Math.round(newPos[1]);
      }
      return newPos;
    }

    private roundPosition(
      pos: [number, number],
      gridWidth: number,
      gridHeight: number,
      gridOffsetX: number,
      gridOffsetY: number,
      gridType: string
    ): void {
      if (gridType === 'isometric') {
        if (gridWidth <= 0 || gridHeight <= 0) {
          pos[0] = Math.round(pos[0]);
          pos[1] = Math.round(pos[1]);
          return;
        }
        // Why do we need this?
        // Take a 2x2 squares, put a diamond inside each square,
        // there is a 5th diamond in the center
        // So, half cells are needed, but some are not to be used.
        // It makes a pattern in diagonal like this:
        // o-o-o-
        // -o-o-o
        // o-o-o-
        let cellX = Math.round(((pos[0] - gridOffsetX) * 2) / gridWidth);
        let cellY = Math.round(((pos[1] - gridOffsetY) * 2) / gridHeight);

        if ((((cellX + cellY) % 2) + 2) % 2 === 1) {
          // This cell should not be used, find the nearest one
          const deltaX =
            (pos[0] - ((cellX / 2) * gridWidth + gridOffsetX)) / gridWidth;
          const deltaY =
            (pos[1] - ((cellY / 2) * gridHeight + gridOffsetY)) / gridHeight;

          if (Math.abs(deltaX) > Math.abs(deltaY)) {
            if (deltaX > 0) {
              cellX++;
            } else {
              cellX--;
            }
          } else {
            if (deltaY > 0) {
              cellY++;
            } else {
              cellY--;
            }
          }
        }
        // magnet to the half cell
        pos[0] = (cellX / 2) * gridWidth + gridOffsetX;
        pos[1] = (cellY / 2) * gridHeight + gridOffsetY;
      } else {
        if (gridWidth <= 0) {
          pos[0] = Math.round(pos[0]);
        } else {
          pos[0] =
            Math.round((pos[0] - gridOffsetX) / gridWidth) * gridWidth +
            gridOffsetX;
        }

        if (gridHeight <= 0) {
          pos[1] = Math.round(pos[1]);
        } else {
          pos[1] =
            Math.round((pos[1] - gridOffsetY) / gridHeight) * gridHeight +
            gridOffsetY;
        }
      }
    }

    roundPositionForResizing(pos: [number, number]): void {
      if (this.gridType === 'isometric') {
        // There is no point to align on the isometric grid when resizing.
        // Use half cells to give a bit more of freedom than for positioning.
        return this.roundPosition(
          pos,
          this.gridWidth / 2,
          this.gridHeight / 2,
          this.gridOffsetX,
          this.gridOffsetY,
          'rectangular'
        );
      }
      return this.roundPosition(
        pos,
        this.gridWidth,
        this.gridHeight,
        this.gridOffsetX,
        this.gridOffsetY,
        this.gridType
      );
    }
  }

  /** @category In-Game Editor */
  export type EditorCameraState = {
    camera2D: EditorCameraState2D;
    camera3D: EditorCameraState3D;
  };

  type EditorCameraState3D = {
    cameraMode: 'free' | 'orbit' | '2d-camera';
    positionX: float;
    positionY: float;
    positionZ: float;
    rotationAngle: float;
    elevationAngle: float;
    distance: float;
  };

  type EditorCameraState2D = {
    centerX: float;
    centerY: float;
    zoom: float;
  };

  class EditorCamera implements CameraControl {
    editor: gdjs.InGameEditor;
    orbitCameraControl: OrbitCameraControl;
    freeCameraControl: FreeCameraControl;
    cameraControl2D: CameraControl2D;
    private _hasChanged = false;
    private _hadChanged = false;
    private _hasChangedWhileRightButtonPressed = false;

    constructor(editor: gdjs.InGameEditor) {
      this.editor = editor;
      this.orbitCameraControl = new OrbitCameraControl(this);
      this.freeCameraControl = new FreeCameraControl(this);
      this.cameraControl2D = new CameraControl2D(this);
      this.orbitCameraControl.setEnabled(false);
    }

    getRotationAngle(): number {
      return this.getActiveCamera().getRotationAngle();
    }

    getElevationAngle(): number {
      return this.getActiveCamera().getElevationAngle();
    }

    isFreeCamera(): boolean {
      return this.freeCameraControl.isEnabled();
    }

    private getActiveCamera() {
      return this.editor.getEditorMode() === '3d-editor'
        ? this.isFreeCamera()
          ? this.freeCameraControl
          : this.orbitCameraControl
        : this.cameraControl2D;
    }

    centerViewOnObject(object: gdjs.RuntimeObject): void {
      if (this.editor.getEditorMode() === '3d-editor') {
        this.switchToOrbitAroundPosition(
          object.getCenterXInScene(),
          object.getCenterYInScene(),
          is3D(object) ? object.getUnrotatedAABBMinZ() : 0
        );
      } else {
        const aabb: AABB3D = { min: [0, 0, 0], max: [0, 0, 0] };
        getInstanceAABB(object, aabb);
        this.cameraControl2D.cameraCenterX = (aabb.min[0] + aabb.max[0]) / 2;
        this.cameraControl2D.cameraCenterY = (aabb.min[1] + aabb.max[1]) / 2;
      }
      this.onHasCameraChanged();
    }

    private switchToOrbitAroundPosition(
      targetX: float,
      targetY: float,
      targetZ: float
    ): void {
      this.orbitCameraControl.target.x = targetX;
      this.orbitCameraControl.target.y = targetY;
      this.orbitCameraControl.target.z = targetZ;
      if (this.freeCameraControl.isEnabled()) {
        this.orbitCameraControl.rotationAngle =
          this.freeCameraControl.rotationAngle;
        this.orbitCameraControl.elevationAngle =
          this.freeCameraControl.elevationAngle;
      }
      this.orbitCameraControl.setEnabled(true);
      this.freeCameraControl.setEnabled(false);
      this.onHasCameraChanged();
    }

    switchToOrbitAroundZ0(maxDistance: number): void {
      if (this.freeCameraControl.isEnabled()) {
        // Match orientation and orbit from the current free camera position.
        this.orbitCameraControl.rotationAngle =
          this.freeCameraControl.rotationAngle;
        this.orbitCameraControl.elevationAngle =
          this.freeCameraControl.elevationAngle;
        this.orbitCameraControl.orbitFromPositionAroundZ0(
          this.freeCameraControl.position.x,
          this.freeCameraControl.position.y,
          this.freeCameraControl.position.z,
          maxDistance
        );
      }

      this.orbitCameraControl.setEnabled(true);
      this.freeCameraControl.setEnabled(false);
      this.onHasCameraChanged();
    }

    switchToFreeCamera(): void {
      this.orbitCameraControl.setEnabled(false);
      this.freeCameraControl.setEnabled(true);

      this.freeCameraControl.position.x = this.orbitCameraControl.getCameraX();
      this.freeCameraControl.position.y = this.orbitCameraControl.getCameraY();
      this.freeCameraControl.position.z = this.orbitCameraControl.getCameraZ();
      this.freeCameraControl.rotationAngle =
        this.orbitCameraControl.rotationAngle;
      this.freeCameraControl.elevationAngle =
        this.orbitCameraControl.elevationAngle;
      this.onHasCameraChanged();
    }

    resetRotationToTopDown(): void {
      this.orbitCameraControl.resetRotationToTopDown();
      this.freeCameraControl.resetRotationToTopDown();
      this.onHasCameraChanged();
    }

    /**
     * Move the camera, keeping its orientation, so that the AABB of the objects
     * fits in the given area of the screen (e.g. the space between the editor panels).
     *
     * @param objects The objects to frame.
     * @param screenArea The area where to frame the objects, in ratios of the screen size.
     * @param margin The ratio of the screen area size kept empty on each side.
     */
    frameObjectsInScreenArea(
      objects: Array<RuntimeObject>,
      screenArea: ScreenArea,
      margin: float
    ): void {
      if (objects.length === 0) return;
      let minX = Number.MAX_VALUE;
      let minY = Number.MAX_VALUE;
      let minZ = Number.MAX_VALUE;
      let maxX = -Number.MAX_VALUE;
      let maxY = -Number.MAX_VALUE;
      let maxZ = -Number.MAX_VALUE;
      for (const object of objects) {
        const aabb = object.getAABB();
        minX = Math.min(minX, aabb.min[0]);
        minY = Math.min(minY, aabb.min[1]);
        minZ = Math.min(minZ, is3D(object) ? object.getUnrotatedAABBMinZ() : 0);
        maxX = Math.max(maxX, aabb.max[0]);
        maxY = Math.max(maxY, aabb.max[1]);
        maxZ = Math.max(maxZ, is3D(object) ? object.getUnrotatedAABBMaxZ() : 0);
      }
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const centerZ = (minZ + maxZ) / 2;

      // Keep the orientation of the camera that is currently used.
      const activeCamera = this.getActiveCamera();
      const yaw = gdjs.toRad(activeCamera.getRotationAngle() + 90);
      const elevation = gdjs.toRad(activeCamera.getElevationAngle());
      const forward: Point3D = [
        -Math.cos(yaw) * Math.cos(elevation),
        -Math.sin(yaw) * Math.cos(elevation),
        -Math.sin(elevation),
      ];
      const right: Point3D = [Math.sin(yaw), -Math.cos(yaw), 0];
      // up = forward x right
      const up: Point3D = [
        forward[1] * right[2] - forward[2] * right[1],
        forward[2] * right[0] - forward[0] * right[2],
        forward[0] * right[1] - forward[1] * right[0],
      ];

      // Express the AABB corners in the camera basis, relatively to the AABB center.
      const cornersRight: Array<float> = [];
      const cornersUp: Array<float> = [];
      const cornersDepth: Array<float> = [];
      for (const cornerX of [minX, maxX]) {
        for (const cornerY of [minY, maxY]) {
          for (const cornerZ of [minZ, maxZ]) {
            const deltaX = cornerX - centerX;
            const deltaY = cornerY - centerY;
            const deltaZ = cornerZ - centerZ;
            cornersRight.push(
              deltaX * right[0] + deltaY * right[1] + deltaZ * right[2]
            );
            cornersUp.push(deltaX * up[0] + deltaY * up[1] + deltaZ * up[2]);
            cornersDepth.push(
              deltaX * forward[0] + deltaY * forward[1] + deltaZ * forward[2]
            );
          }
        }
      }

      // The screen area in normalized device coordinates (y going up), with the margin.
      const areaWidth = screenArea.maxX - screenArea.minX;
      const areaHeight = screenArea.maxY - screenArea.minY;
      if (areaWidth <= 0 || areaHeight <= 0) return;
      const ndcLeft = 2 * (screenArea.minX + margin * areaWidth) - 1;
      const ndcRight = 2 * (screenArea.maxX - margin * areaWidth) - 1;
      const ndcTop = 1 - 2 * (screenArea.minY + margin * areaHeight);
      const ndcBottom = 1 - 2 * (screenArea.maxY - margin * areaHeight);

      const runtimeGame = this.editor.getRuntimeGame();
      const aspectRatio =
        runtimeGame.getGameResolutionWidth() /
        runtimeGame.getGameResolutionHeight();
      const tanHalfVerticalFov = Math.tan(0.5 * gdjs.toRad(editorCameraFov));
      const tanHalfHorizontalFov = tanHalfVerticalFov * aspectRatio;

      // For a camera distance, the range of camera offsets (along one screen axis)
      // that keeps every corner inside [ndcMin, ndcMax], or null if there is none.
      const getOffsetRange = (
        distance: float,
        cornerOffsets: Array<float>,
        tanHalfFov: float,
        ndcMin: float,
        ndcMax: float
      ): [float, float] | null => {
        let offsetMin = -Number.MAX_VALUE;
        let offsetMax = Number.MAX_VALUE;
        for (let index = 0; index < cornerOffsets.length; index++) {
          const halfExtent = (distance + cornersDepth[index]) * tanHalfFov;
          offsetMin = Math.max(
            offsetMin,
            cornerOffsets[index] - ndcMax * halfExtent
          );
          offsetMax = Math.min(
            offsetMax,
            cornerOffsets[index] - ndcMin * halfExtent
          );
        }
        return offsetMin <= offsetMax ? [offsetMin, offsetMax] : null;
      };
      const getOffsetRanges = (distance: float) => {
        const rightRange = getOffsetRange(
          distance,
          cornersRight,
          tanHalfHorizontalFov,
          ndcLeft,
          ndcRight
        );
        const upRange = getOffsetRange(
          distance,
          cornersUp,
          tanHalfVerticalFov,
          ndcBottom,
          ndcTop
        );
        return rightRange && upRange ? { rightRange, upRange } : null;
      };

      // Find the smallest distance for which the corners fit (the fitting is monotonic).
      const minimumDistance = 10;
      let nearDistance = Math.max(
        minimumDistance,
        -Math.min(...cornersDepth) + minimumDistance
      );
      let farDistance = nearDistance;
      while (!getOffsetRanges(farDistance) && farDistance < 1e9) {
        nearDistance = farDistance;
        farDistance *= 2;
      }
      for (let iteration = 0; iteration < 40; iteration++) {
        const middleDistance = (nearDistance + farDistance) / 2;
        if (getOffsetRanges(middleDistance)) {
          farDistance = middleDistance;
        } else {
          nearDistance = middleDistance;
        }
      }
      const offsetRanges = getOffsetRanges(farDistance);
      if (!offsetRanges) return;
      const rightOffset =
        (offsetRanges.rightRange[0] + offsetRanges.rightRange[1]) / 2;
      const upOffset = (offsetRanges.upRange[0] + offsetRanges.upRange[1]) / 2;

      this.switchToOrbitAroundPosition(
        centerX + rightOffset * right[0] + upOffset * up[0],
        centerY + rightOffset * right[1] + upOffset * up[1],
        centerZ + rightOffset * right[2] + upOffset * up[2]
      );
      this.orbitCameraControl.distance = farDistance;
      this.onHasCameraChanged();
    }

    step(): void {
      this._handlePointerLock();

      const runtimeGame = this.editor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();

      const touchIds = getCurrentTouchIdentifiers(inputManager);
      const touchCount = touchIds.length;

      // Always allow to use Space+click to switch to free camera and pan.
      // Display a grab cursor to indicate that.
      this.editor.setCursorIcon('');
      if (isSpacePressed(inputManager)) {
        this.editor.setCursorIcon('grab');

        // Switch to pan if space + left click is used.
        if (inputManager.isMouseButtonPressed(0) && !this.isFreeCamera()) {
          this.switchToFreeCamera();
        }
      }
      // Also switch to pan if shift + wheel click is used.
      if (
        isShiftPressed(inputManager) &&
        inputManager.isMouseButtonPressed(2) &&
        !this.isFreeCamera()
      ) {
        this.switchToFreeCamera();
      }
      // Shift to orbit if just mouse wheel click is used
      if (
        !isShiftPressed(inputManager) &&
        inputManager.isMouseButtonPressed(2) &&
        this.isFreeCamera()
      ) {
        const maxDistance = 4000; // Large enough to orbit quickly on most parts of a level.
        this.switchToOrbitAroundZ0(maxDistance);
      }
      // With touches, 2 touches will always pan/zoom the camera with the free camera.
      if (touchCount === 2 && !this.isFreeCamera()) {
        this.switchToFreeCamera();
      }
      // With touches, 3 touches will orbit around the point "in front of the camera".
      if (
        (touchCount === 3 ||
          this.editor
            .getShortcuts()
            .isPressed(inputManager, 'IN_GAME_EDITOR_ORBIT_CAMERA')) &&
        this.isFreeCamera()
      ) {
        const maxDistance = 4000; // Large enough to orbit quickly on most parts of a level.
        this.switchToOrbitAroundZ0(maxDistance);
      }

      if (this.editor.getEditorMode() === '3d-editor') {
        this.orbitCameraControl.step();
        this.freeCameraControl.step();
      } else {
        this.cameraControl2D.step();
      }

      if (inputManager.isMouseButtonPressed(1)) {
        if (this._hasChanged) this._hasChangedWhileRightButtonPressed = true;
      } else if (!inputManager.isMouseButtonReleased(1)) {
        this._hasChangedWhileRightButtonPressed = false;
      }

      if (this._hadChanged && !this._hasChanged) {
        this._sendCameraState();
      }
      this._hadChanged = this._hasChanged;
      this._hasChanged = false;
    }

    private _handlePointerLock() {
      const runtimeGame = this.editor.getRuntimeGame();
      const renderer = runtimeGame.getRenderer();

      if (this.editor.getEditorMode() === '2d-editor') {
        if (renderer.isPointerLocked()) {
          renderer.exitPointerLock('in-game-editor');
        }
        return;
      }
      const inputManager = runtimeGame.getInputManager();
      const isRightButtonPressed = inputManager.isMouseButtonPressed(1);
      const isMiddleButtonPressed = inputManager.isMouseButtonPressed(2);

      // Request pointer lock when right or middle button is pressed,
      // but only after the delay to ensure it's not a click.
      if (
        (isRightButtonPressed &&
          this.editor._rightCursorButtonWatcher.getPressedDuration() >
            pressAndReleaseForClickDuration) ||
        (isMiddleButtonPressed &&
          this.editor._middleCursorButtonWatcher.getPressedDuration() >
            pressAndReleaseForClickDuration)
      ) {
        renderer.requestPointerLock('in-game-editor');
      }

      // Exit pointer lock as soon as we can.
      if (!isRightButtonPressed && !isMiddleButtonPressed) {
        if (renderer.isPointerLocked()) {
          renderer.exitPointerLock('in-game-editor');
        }
      }
    }

    onHasCameraChanged() {
      this._hasChanged = true;
    }

    /**
     * The right button also moves the camera (rotating it, or flying with
     * the keyboard while it's held): it's then not a click.
     */
    hasChangedWhileRightButtonPressed(): boolean {
      return this._hasChangedWhileRightButtonPressed;
    }

    updateCamera(currentScene: RuntimeScene, layer: RuntimeLayer): void {
      this.getActiveCamera().updateCamera(currentScene, layer);

      // The camera of the 2D editor moves away from the 2D plane when zooming
      // out: the far plane follows it, so that the plane and what the game
      // shows behind it stay visible at any zoom.
      const layerRenderer = layer.getRenderer();
      const threeCamera = layerRenderer.getThreeCamera();
      const distanceToPlane =
        this.editor.getEditorMode() === '2d-editor' &&
        threeCamera instanceof THREE.PerspectiveCamera
          ? layer.getCameraZ(threeCamera.fov)
          : 0;
      layerRenderer.setCamera3DFarPlaneDistance(
        distanceToPlane + layer.getInitialCamera3DFarPlaneDistance()
      );
    }

    zoomBy(zoomInFactor: float): void {
      this.getActiveCamera().zoomBy(zoomInFactor);
      this.onHasCameraChanged();
    }

    setTopDownAndZoom(zoom: float, shouldApplyToAllEditorMode = false): void {
      if (
        this.editor.getEditorMode() === '3d-editor' ||
        shouldApplyToAllEditorMode
      ) {
        const distance = this._getCameraZFromZoom(zoom);
        this.switchToOrbitAroundPosition(
          this.getAnchorX(),
          this.getAnchorY(),
          0
        );
        this.resetRotationToTopDown();
        this.orbitCameraControl.distance = distance;
      }
      if (
        this.editor.getEditorMode() === '2d-editor' ||
        shouldApplyToAllEditorMode
      ) {
        this.cameraControl2D.setCameraZoom(zoom);
      }
      this.onHasCameraChanged();
    }

    setTopDownAndCenter(
      x: float,
      y: float,
      z: float,
      shouldApplyToAllEditorMode = false
    ): void {
      if (
        this.editor.getEditorMode() === '3d-editor' ||
        shouldApplyToAllEditorMode
      ) {
        this.switchToOrbitAroundPosition(x, y, z);
        this.resetRotationToTopDown();
      }
      if (
        this.editor.getEditorMode() === '2d-editor' ||
        shouldApplyToAllEditorMode
      ) {
        this.cameraControl2D.cameraCenterX = x;
        this.cameraControl2D.cameraCenterY = y;
      }
    }

    getAnchorX(): float {
      return this.getActiveCamera().getAnchorX();
    }
    getAnchorY(): float {
      return this.getActiveCamera().getAnchorY();
    }
    getAnchorZ(): float {
      return this.getActiveCamera().getAnchorZ();
    }

    zoomToInitialPosition(visibleScreenArea: {
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    }) {
      const runtimeGame = this.editor.getRuntimeGame();
      this.zoomToFitArea(
        {
          minX: 0,
          minY: 0,
          minZ: 0,
          maxX: runtimeGame.getOriginalWidth(),
          maxY: runtimeGame.getOriginalHeight(),
          maxZ: 0,
        },
        visibleScreenArea,
        0.1
      );
    }

    zoomToFitObjects(
      objects: Array<RuntimeObject>,
      visibleScreenArea: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      },
      margin: float
    ) {
      if (objects.length === 0) {
        const runtimeGame = this.editor.getRuntimeGame();
        this.zoomToFitArea(
          {
            minX: 0,
            minY: 0,
            minZ: 0,
            maxX: runtimeGame.getOriginalWidth(),
            maxY: runtimeGame.getOriginalHeight(),
            maxZ: 0,
          },
          visibleScreenArea,
          0.1
        );
      }
      let minX = Number.MAX_VALUE;
      let minY = Number.MAX_VALUE;
      let minZ = Number.MAX_VALUE;
      let maxX = Number.MIN_VALUE;
      let maxY = Number.MIN_VALUE;
      let maxZ = Number.MIN_VALUE;
      for (const object of objects) {
        const aabb = object.getAABB();
        minX = Math.min(minX, aabb.min[0]);
        minY = Math.min(minY, aabb.min[1]);
        minZ = Math.min(minZ, is3D(object) ? object.getUnrotatedAABBMinZ() : 0);
        maxX = Math.max(maxX, aabb.max[0]);
        maxY = Math.max(maxY, aabb.max[1]);
        maxZ = Math.max(maxZ, is3D(object) ? object.getUnrotatedAABBMaxZ() : 0);
      }
      this.zoomToFitArea(
        {
          minX,
          minY,
          minZ,
          maxX,
          maxY,
          maxZ,
        },
        visibleScreenArea,
        margin
      );
    }

    zoomToFitArea(
      sceneArea: {
        minX: number;
        minY: number;
        minZ: number;
        maxX: number;
        maxY: number;
        maxZ: number;
      },
      visibleScreenArea: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      },
      margin: float,
      shouldApplyToAllEditorMode = false
    ) {
      const sceneAreaWidth = sceneArea.maxX - sceneArea.minX;
      const sceneAreaHeight = sceneArea.maxY - sceneArea.minY;

      const runtimeGame = this.editor.getRuntimeGame();
      const renderedWidth = runtimeGame.getGameResolutionWidth();
      const renderedHeight = runtimeGame.getGameResolutionHeight();
      const editorWidth =
        (visibleScreenArea.maxX - visibleScreenArea.minX) * renderedWidth;
      const editorHeight =
        (visibleScreenArea.maxY - visibleScreenArea.minY) * renderedHeight;
      const isContentWider =
        editorWidth * sceneAreaHeight < sceneAreaWidth * editorHeight;
      const zoom =
        (1 - 2 * margin) *
        (isContentWider
          ? editorWidth / sceneAreaWidth
          : editorHeight / sceneAreaHeight);

      const sceneAreaCenterX = (sceneArea.maxX + sceneArea.minX) / 2;
      const sceneAreaCenterY = (sceneArea.maxY + sceneArea.minY) / 2;

      this.setTopDownAndCenter(
        sceneAreaCenterX,
        sceneAreaCenterY,
        sceneArea.minZ,
        shouldApplyToAllEditorMode
      );
      this.setTopDownAndZoom(zoom, shouldApplyToAllEditorMode);
      this.onHasCameraChanged();
    }

    /**
     * Get the camera center Z position.
     *
     * @param zoom The camera zoom.
     * @return The z position of the camera
     */
    _getCameraZFromZoom = (zoom: float): float => {
      const runtimeGame = this.editor.getRuntimeGame();
      // Set the camera so that it displays the whole PixiJS plane, as if it was a 2D rendering.
      // The Z position is computed by taking the half height of the displayed rendering,
      // and using the angle of the triangle defined by the field of view to compute the length
      // of the triangle defining the distance between the camera and the rendering plane.
      return (
        (0.5 * runtimeGame.getGameResolutionHeight()) /
        zoom /
        Math.tan(0.5 * gdjs.toRad(editorCameraFov))
      );
    };

    getCameraState(): EditorCameraState {
      return {
        camera3D: (this.isFreeCamera()
          ? this.freeCameraControl
          : this.orbitCameraControl
        )._getCameraState(),
        camera2D: this.cameraControl2D._getCameraState(),
      };
    }

    restoreCameraState(cameraState: EditorCameraState) {
      this.cameraControl2D._restoreCameraState(cameraState.camera2D);
      if (cameraState.camera3D.cameraMode === 'free') {
        this.orbitCameraControl.setEnabled(false);
        this.freeCameraControl.setEnabled(true);
        this.freeCameraControl._restoreCameraState(cameraState.camera3D);
      } else {
        this.freeCameraControl.setEnabled(false);
        this.orbitCameraControl.setEnabled(true);
        this.orbitCameraControl._restoreCameraState(cameraState.camera3D);
      }
      this.onHasCameraChanged();
    }

    private _sendCameraState() {
      const runtimeGame = this.editor.getRuntimeGame();
      const debuggerClient = runtimeGame._debuggerClient;
      if (!debuggerClient) return;
      debuggerClient.sendCameraState(this.getCameraState());
    }
  }

  interface CameraControl {
    step(): void;
    updateCamera(currentScene: RuntimeScene, layer: RuntimeLayer): void;
    zoomBy(zoomInFactor: float): void;
    resetRotationToTopDown(): void;
    getAnchorX(): float;
    getAnchorY(): float;
    getAnchorZ(): float;
    getRotationAngle(): float;
    getElevationAngle(): float;
  }

  class OrbitCameraControl implements CameraControl {
    private _editorCamera: EditorCamera;
    target: THREE.Vector3 = new THREE.Vector3();
    rotationAngle: float = 0;
    elevationAngle: float = 90;
    distance: float = 800;
    private _isEnabled: boolean = true;

    private _lastCursorX: float = 0;
    private _lastCursorY: float = 0;
    private _wasMouseRightButtonPressed = false;
    private _wasMouseMiddleButtonPressed = false;

    private _gestureActiveTouchIds: Array<integer> = [];
    private _gestureLastCentroidX: float = 0;
    private _gestureLastCentroidY: float = 0;

    constructor(editorCamera: EditorCamera) {
      this._editorCamera = editorCamera;
    }

    getRotationAngle(): number {
      return this.rotationAngle;
    }

    getElevationAngle(): number {
      return this.elevationAngle;
    }

    isEnabled(): boolean {
      return this._isEnabled;
    }

    setEnabled(isEnabled: boolean): void {
      this._isEnabled = isEnabled;
      this._editorCamera.onHasCameraChanged();
    }

    step(): void {
      const runtimeGame = this._editorCamera.editor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();
      const renderer = runtimeGame.getRenderer();
      const isRightButtonPressed = inputManager.isMouseButtonPressed(1);
      const isMiddleButtonPressed = inputManager.isMouseButtonPressed(2);

      if (this._isEnabled) {
        // Right click: rotate the camera.
        // Middle click: also rotate the camera.
        if (
          (isRightButtonPressed &&
            // The camera should not move the 1st frame
            this._wasMouseRightButtonPressed) ||
          (isMiddleButtonPressed &&
            // The camera should not move the 1st frame
            this._wasMouseMiddleButtonPressed)
        ) {
          // Use movement deltas when pointer is locked, otherwise use cursor position delta
          const xDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementX()
            : inputManager.getCursorX() - this._lastCursorX;
          const yDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementY()
            : inputManager.getCursorY() - this._lastCursorY;

          const rotationSpeed = 0.2;
          this.rotationAngle += xDelta * rotationSpeed;
          this.elevationAngle += yDelta * rotationSpeed;
          this._editorCamera.onHasCameraChanged();
        }

        // Mouse wheel: movement on the plane or forward/backward movement.
        const wheelDeltaY = inputManager.getMouseWheelDelta();
        if (wheelDeltaY !== 0 && shouldZoom(inputManager)) {
          this.distance = Math.max(
            10,
            this.distance * Math.pow(2, -wheelDeltaY / 512)
          );
          this._editorCamera.onHasCameraChanged();
        }

        // Movement with keyboard: zoom in/out.
        if (isControlOrCmdPressed(inputManager)) {
          if (inputManager.wasKeyJustPressed(EQUAL_KEY)) {
            this.zoomBy(zoomInFactor);
          } else if (inputManager.wasKeyJustPressed(MINUS_KEY)) {
            this.zoomBy(zoomOutFactor);
          }
        }

        // Touch gestures
        const touchIds = getCurrentTouchIdentifiers(inputManager);
        const touchCount = touchIds.length;

        if (touchCount === 0) {
          this._gestureActiveTouchIds = [];
        } else if (!areSameTouchesSet(this._gestureActiveTouchIds, touchIds)) {
          // Start or reinitialize gesture tracking
          this._gestureActiveTouchIds = touchIds.slice();
          if (touchCount === 3) {
            const centroid3 = getTouchesCentroid(inputManager);
            this._gestureLastCentroidX = centroid3.x;
            this._gestureLastCentroidY = centroid3.y;
          }
        } else {
          // Process ongoing gesture
          if (touchCount === 3) {
            // Three-finger rotation:
            // - adjust elevation angle from vertical movement of centroid
            // - adjust rotation angle from horizontal movement of centroid
            const centroid3 = getTouchesCentroid(inputManager);
            const dx3 = centroid3.x - this._gestureLastCentroidX;
            const dy3 = centroid3.y - this._gestureLastCentroidY;
            if (dx3 !== 0) {
              const tiltSpeed = 0.2;
              this.rotationAngle += dx3 * tiltSpeed;
              this._editorCamera.onHasCameraChanged();
            }
            if (dy3 !== 0) {
              const tiltSpeed = 0.2;
              this.elevationAngle += dy3 * tiltSpeed;
              if (this.elevationAngle < -45) this.elevationAngle = -45;
              if (this.elevationAngle > 175) this.elevationAngle = 175;
              this._editorCamera.onHasCameraChanged();
            }
            this._gestureLastCentroidX = centroid3.x;
            this._gestureLastCentroidY = centroid3.y;
          }
        }
      } else {
        // Reset gesture tracking when camera control is disabled.
        this._gestureActiveTouchIds = [];
      }

      this._wasMouseRightButtonPressed = isRightButtonPressed;
      this._wasMouseMiddleButtonPressed = isMiddleButtonPressed;
      this._lastCursorX = inputManager.getCursorX();
      this._lastCursorY = inputManager.getCursorY();
    }

    getAnchorX(): float {
      return this.target.x;
    }

    getAnchorY(): float {
      return this.target.y;
    }

    getAnchorZ(): float {
      return this.target.z;
    }

    private _getCameraForwardVector(): Point3D {
      // Camera forward (from camera toward where it looks), unit length.
      const cosYaw = Math.cos(gdjs.toRad(this.rotationAngle + 90));
      const sinYaw = Math.sin(gdjs.toRad(this.rotationAngle + 90));
      const cosEl = Math.cos(gdjs.toRad(this.elevationAngle));
      const sinEl = Math.sin(gdjs.toRad(this.elevationAngle));

      const fwdX = -cosYaw * cosEl;
      const fwdY = -sinYaw * cosEl;
      const fwdZ = -sinEl;

      return [fwdX, fwdY, fwdZ];
    }

    getCameraX(): float {
      const [fwdX, ,] = this._getCameraForwardVector();
      return this.target.x - this.distance * fwdX;
    }

    getCameraY(): float {
      const [, fwdY] = this._getCameraForwardVector();
      return this.target.y - this.distance * fwdY;
    }

    getCameraZ(): float {
      const [, , fwdZ] = this._getCameraForwardVector();
      return this.target.z - this.distance * fwdZ;
    }

    orbitFromPositionAroundZ0(
      x: float,
      y: float,
      z: float,
      targetMaxDistance: float
    ): void {
      const [fwdX, fwdY, fwdZ] = this._getCameraForwardVector();

      // Intersect ray P(t) = camera position + t * forward with plane z = 0:
      // z + t*fwdZ = 0 => t = -z / fwdZ
      let tPlane: number | null = null;
      if (Math.abs(fwdZ) > 1e-6) {
        const t = -z / fwdZ;
        // Only keep intersections "in front" of the camera
        if (t > 0) tPlane = t;
      }

      // Choose distance along the ray:
      // - If there is a valid intersection within targetMaxDistance, use it
      // - Otherwise, clamp to targetMaxDistance
      const distance =
        tPlane !== null && tPlane <= targetMaxDistance
          ? tPlane
          : targetMaxDistance;

      // Target point = point ahead of camera along forward by distance
      this.target.x = x + fwdX * distance;
      this.target.y = y + fwdY * distance;
      this.target.z = z + fwdZ * distance;

      // Distance so that orbit camera stays exactly at the specified position
      this.distance = distance;
    }

    updateCamera(currentScene: RuntimeScene, layer: RuntimeLayer): void {
      const layerName = layer.getName();
      layer.setCameraX(this.getCameraX());
      layer.setCameraY(this.getCameraY());
      setCameraZ(currentScene, this.getCameraZ(), layerName, 0);
      setCameraRotationX(currentScene, 90 - this.elevationAngle, layerName, 0);
      setCameraRotationY(currentScene, 0, layerName, 0);
      layer.setCameraRotation(this.rotationAngle);
    }

    zoomBy(zoomFactor: float): void {
      // The distance is proportional to the inverse of the zoom.
      this.distance /= zoomFactor;
      this._editorCamera.onHasCameraChanged();
    }

    resetRotationToTopDown(): void {
      this.rotationAngle = 0;
      this.elevationAngle = 90;
      this._editorCamera.onHasCameraChanged();
    }

    _getCameraState(): EditorCameraState3D {
      return {
        cameraMode: 'orbit',
        positionX: this.target.x,
        positionY: this.target.y,
        positionZ: this.target.z,
        rotationAngle: this.rotationAngle,
        elevationAngle: this.elevationAngle,
        distance: this.distance,
      };
    }

    _restoreCameraState(cameraState: EditorCameraState3D): void {
      if (cameraState.cameraMode !== 'orbit') {
        return;
      }
      this.target.x = cameraState.positionX;
      this.target.y = cameraState.positionY;
      this.target.z = cameraState.positionZ;
      this.rotationAngle = cameraState.rotationAngle;
      this.elevationAngle = cameraState.elevationAngle;
      this.distance = cameraState.distance;
      this._editorCamera.onHasCameraChanged();
    }
  }

  class FreeCameraControl implements CameraControl {
    private _editorCamera: EditorCamera;
    position: THREE.Vector3 = new THREE.Vector3();
    rotationAngle: float = 0;
    elevationAngle: float = 30;
    private _isEnabled: boolean = true;
    private _euler: THREE.Euler = new THREE.Euler(0, 0, 0, 'ZYX');
    private _rotationMatrix: THREE.Matrix4 = new THREE.Matrix4();

    private _lastCursorX: float = 0;
    private _lastCursorY: float = 0;
    private _wasMouseRightButtonPressed = false;

    // Touch gesture state
    private _gestureActiveTouchIds: Array<integer> = [];
    private _gestureLastCentroidX: float = 0;
    private _gestureLastCentroidY: float = 0;
    private _gestureLastDistance: float = 0;

    constructor(editorCamera: EditorCamera) {
      this._editorCamera = editorCamera;
    }

    getRotationAngle(): number {
      return this.rotationAngle;
    }

    getElevationAngle(): number {
      return this.elevationAngle;
    }

    isEnabled(): boolean {
      return this._isEnabled;
    }

    setEnabled(isEnabled: boolean): void {
      this._isEnabled = isEnabled;
      this._editorCamera.onHasCameraChanged();
    }

    step(): void {
      const runtimeGame = this._editorCamera.editor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();
      const renderer = runtimeGame.getRenderer();
      const isRightButtonPressed = inputManager.isMouseButtonPressed(1);
      if (this._isEnabled) {
        const { right, up, forward } = this.getCameraVectors();

        const moveCameraByVector = (vector: THREE.Vector3, scale: number) => {
          this.position.x += vector.x * scale;
          this.position.y += vector.y * scale;
          this.position.z += vector.z * scale;
          this._editorCamera.onHasCameraChanged();
        };

        // Mouse wheel: movement on the plane or forward/backward movement.
        const wheelDeltaY = inputManager.getMouseWheelDelta();
        const wheelDeltaX = inputManager.getMouseWheelDeltaX();
        if (wheelDeltaY !== 0 && shouldZoom(inputManager)) {
          moveCameraByVector(forward, wheelDeltaY);
        } else if (
          wheelDeltaY !== 0 &&
          shouldScrollHorizontally(inputManager)
        ) {
          moveCameraByVector(right, wheelDeltaY / 5);
        } else if (wheelDeltaX !== 0 || wheelDeltaY !== 0) {
          moveCameraByVector(up, wheelDeltaY / 5);
          moveCameraByVector(right, wheelDeltaX / 5);
        }

        // Touch gestures
        const touchIds = getCurrentTouchIdentifiers(inputManager);
        const touchCount = touchIds.length;

        if (touchCount === 0) {
          this._gestureActiveTouchIds = [];
        } else if (!areSameTouchesSet(this._gestureActiveTouchIds, touchIds)) {
          // Start or reinitialize gesture tracking
          this._gestureActiveTouchIds = touchIds.slice();
          if (touchCount === 2) {
            const centroid = getTouchesCentroid(inputManager);
            this._gestureLastCentroidX = centroid.x;
            this._gestureLastCentroidY = centroid.y;
            this._gestureLastDistance = getTouchesDistance(inputManager);
          }
        } else {
          // Process ongoing gesture
          if (touchCount === 2) {
            // Pan: move on the camera plane by centroid delta
            const centroid = getTouchesCentroid(inputManager);
            const dx = (centroid.x - this._gestureLastCentroidX) * 5;
            const dy = (centroid.y - this._gestureLastCentroidY) * 5;
            if (dx !== 0 || dy !== 0) {
              moveCameraByVector(up, dy);
              moveCameraByVector(right, -dx);
              this._gestureLastCentroidX = centroid.x;
              this._gestureLastCentroidY = centroid.y;
            }

            // Pinch: zoom forward/backward based on distance delta
            const dist = getTouchesDistance(inputManager);
            const pinchDelta = (dist - this._gestureLastDistance) * 10;
            if (pinchDelta !== 0) {
              moveCameraByVector(forward, pinchDelta);
              this._gestureLastDistance = dist;
            }
          }
        }

        // Movement with the keyboard:
        // Either arrow keys (move in the camera plane) or the customizable
        // shortcuts (by default WASD for a "FPS move" + Q/E for up/down).
        // Shift makes the camera move faster.
        const moveSpeed = isShiftPressed(inputManager) ? 48 : 6;

        if (
          !isControlOrCmdPressed(inputManager) &&
          !isAltPressed(inputManager)
        ) {
          if (inputManager.isKeyPressed(LEFT_KEY)) {
            moveCameraByVector(right, -moveSpeed);
          }
          if (inputManager.isKeyPressed(RIGHT_KEY)) {
            moveCameraByVector(right, moveSpeed);
          }
          if (inputManager.isKeyPressed(UP_KEY)) {
            moveCameraByVector(up, moveSpeed);
          }
          if (inputManager.isKeyPressed(DOWN_KEY)) {
            moveCameraByVector(up, -moveSpeed);
          }
        }

        const shortcuts = this._editorCamera.editor.getShortcuts();
        const isMoveCameraShortcutPressed = (commandName: string) =>
          shortcuts.isPressed(inputManager, commandName, true);
        // Forward/back
        if (isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_FORWARD')) {
          moveCameraByVector(forward, moveSpeed);
        }
        if (
          isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_BACKWARD')
        ) {
          moveCameraByVector(forward, -moveSpeed);
        }

        // Left/right (strafe)
        if (isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_LEFT')) {
          moveCameraByVector(right, -moveSpeed);
        }
        if (isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_RIGHT')) {
          moveCameraByVector(right, moveSpeed);
        }

        // Up/down
        if (isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_DOWN')) {
          moveCameraByVector(up, -moveSpeed);
        }
        if (isMoveCameraShortcutPressed('IN_GAME_EDITOR_MOVE_CAMERA_UP')) {
          moveCameraByVector(up, moveSpeed);
        }

        // Movement with keyboard: zoom in/out.
        if (isControlOrCmdPressed(inputManager)) {
          if (inputManager.wasKeyJustPressed(EQUAL_KEY)) {
            this.zoomBy(zoomInFactor);
          } else if (inputManager.wasKeyJustPressed(MINUS_KEY)) {
            this.zoomBy(zoomOutFactor);
          }
        }

        // Space + click: move the camera on its plane.
        // Shift + Wheel click: same.
        if (
          (isSpacePressed(inputManager) &&
            inputManager.isMouseButtonPressed(0)) ||
          (isShiftPressed(inputManager) && inputManager.isMouseButtonPressed(2))
        ) {
          // Use movement deltas when pointer is locked, otherwise use cursor position delta
          const xDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementX()
            : inputManager.getCursorX() - this._lastCursorX;
          const yDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementY()
            : inputManager.getCursorY() - this._lastCursorY;
          moveCameraByVector(up, yDelta);
          moveCameraByVector(right, -xDelta);
        }

        // Right click: rotate the camera.
        if (
          isRightButtonPressed &&
          // The camera should not move the 1st frame
          this._wasMouseRightButtonPressed
        ) {
          // Use movement deltas when pointer is locked, otherwise use cursor position delta
          const xDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementX()
            : inputManager.getCursorX() - this._lastCursorX;
          const yDelta = renderer.isPointerLocked()
            ? inputManager.getMouseMovementY()
            : inputManager.getCursorY() - this._lastCursorY;

          const rotationSpeed = 0.2;
          this.rotationAngle += xDelta * rotationSpeed;
          this.elevationAngle += yDelta * rotationSpeed;
          this._editorCamera.onHasCameraChanged();
        }
      } else {
        // Reset gesture tracking when camera control is disabled.
        this._gestureActiveTouchIds = [];
      }
      this._wasMouseRightButtonPressed = isRightButtonPressed;
      this._lastCursorX = inputManager.getCursorX();
      this._lastCursorY = inputManager.getCursorY();
    }

    moveForward(distanceDelta: number) {
      const { forward } = this.getCameraVectors();

      const moveCameraByVector = (vector: THREE.Vector3, scale: number) => {
        this.position.x += vector.x * scale;
        this.position.y += vector.y * scale;
        this.position.z += vector.z * scale;
        this._editorCamera.onHasCameraChanged();
      };

      moveCameraByVector(forward, distanceDelta);
    }

    updateCamera(currentScene: RuntimeScene, layer: RuntimeLayer): void {
      const layerName = layer.getName();
      layer.setCameraX(this.position.x);
      layer.setCameraY(this.position.y);
      setCameraZ(currentScene, this.position.z, layerName, 0);
      setCameraRotationX(currentScene, 90 - this.elevationAngle, layerName, 0);
      setCameraRotationY(currentScene, 0, layerName, 0);
      layer.setCameraRotation(this.rotationAngle);
    }

    private getCameraVectors() {
      this._euler.x = gdjs.toRad(90 - this.elevationAngle);
      this._euler.z = gdjs.toRad(this.rotationAngle);
      this._rotationMatrix.makeRotationFromEuler(this._euler);

      // threeCamera.matrixWorld is a 4x4. In Three.js, the columns correspond to:
      //   [ right.x,   up.x,    forwardNeg.x,  pos.x
      //     right.y,   up.y,    forwardNeg.y,  pos.y
      //     right.z,   up.z,    forwardNeg.z,  pos.z
      //     0,         0,       0,             1     ]
      //
      // By default, a Three.js camera looks down the -Z axis, so the "forward" axis
      // in the matrix is actually the negative Z column. We'll call it "forward" below.
      const elements = this._rotationMatrix.elements;

      // Local right axis in world space:
      const right = new THREE.Vector3(elements[0], elements[1], elements[2]);
      // Local forward axis in world space (note we take the negative of that column).
      const forward = new THREE.Vector3(
        elements[8],
        elements[9],
        -elements[10]
      );

      // Local up axis in world space: orthogonal to both right and forward.
      const up = new THREE.Vector3().crossVectors(forward, right);

      // Normalize them, just in case (they should generally be unit vectors).
      right.normalize();
      up.normalize();
      forward.normalize();

      return { right, up, forward };
    }

    getAnchorX(): float {
      return this.position.x;
    }

    getAnchorY(): float {
      return this.position.y;
    }

    getAnchorZ(): float {
      return this.position.z;
    }

    zoomBy(zoomInFactor: float): void {
      this.moveForward(zoomInFactor > 1 ? 200 : -200);
      this._editorCamera.onHasCameraChanged();
    }

    resetRotationToTopDown(): void {
      this.rotationAngle = 0;
      this.elevationAngle = 90;
      this._editorCamera.onHasCameraChanged();
    }

    _getCameraState(): EditorCameraState3D {
      return {
        cameraMode: 'free',
        positionX: this.position.x,
        positionY: this.position.y,
        positionZ: this.position.z,
        rotationAngle: this.rotationAngle,
        elevationAngle: this.elevationAngle,
        distance: 0,
      };
    }

    _restoreCameraState(cameraState: EditorCameraState3D): void {
      if (cameraState.cameraMode !== 'free') {
        return;
      }
      this.position.x = cameraState.positionX;
      this.position.y = cameraState.positionY;
      this.position.z = cameraState.positionZ;
      this.rotationAngle = cameraState.rotationAngle;
      this.elevationAngle = cameraState.elevationAngle;
      this._editorCamera.onHasCameraChanged();
    }
  }

  class CameraControl2D implements CameraControl {
    private _editorCamera: EditorCamera;
    private _isEnabled: boolean = true;
    cameraCenterX: float = 0;
    cameraCenterY: float = 0;
    cameraZoom: float = 1;

    private _lastCursorX: float = 0;
    private _lastCursorY: float = 0;

    // Touch gesture state
    private _gestureActiveTouchIds: Array<integer> = [];
    private _gestureLastCentroidX: float = 0;
    private _gestureLastCentroidY: float = 0;
    private _gestureLastDistance: float = 0;

    constructor(editorCamera: EditorCamera) {
      this._editorCamera = editorCamera;
    }

    getRotationAngle(): number {
      return 0;
    }

    getElevationAngle(): number {
      return 90;
    }

    isEnabled(): boolean {
      return this._isEnabled;
    }

    setEnabled(isEnabled: boolean): void {
      this._isEnabled = isEnabled;
      this._editorCamera.onHasCameraChanged();
    }

    step(): void {
      const runtimeGame = this._editorCamera.editor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();
      const isLeftButtonPressed = inputManager.isMouseButtonPressed(0);
      const isMiddleButtonPressed = inputManager.isMouseButtonPressed(2);
      const currentScene = this._editorCamera.editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      const cursorX = gdjs.evtTools.input.getCursorX(currentScene, '', 0);
      const cursorY = gdjs.evtTools.input.getCursorY(currentScene, '', 0);

      if (this._isEnabled) {
        // Drag the camera.
        if (
          isMiddleButtonPressed ||
          (isSpacePressed(inputManager) && isLeftButtonPressed)
        ) {
          this.cameraCenterX -= cursorX - this._lastCursorX;
          this.cameraCenterY -= cursorY - this._lastCursorY;
          this._editorCamera.onHasCameraChanged();
          this._editorCamera.editor.setCursorIcon('grab');
        }
        if (isSpacePressed(inputManager)) {
          this._editorCamera.editor.setCursorIcon('grab');
          this._editorCamera.editor.captureLeftMouseButton();
        }

        // Mouse wheel: zoom and scroll.
        // Note: `getMouseWheelDelta()` returns `-event.deltaY`, whereas
        // `getMouseWheelDeltaX()` returns `event.deltaX` (not negated).
        const wheelDeltaY = inputManager.getMouseWheelDelta();
        const wheelDeltaX = inputManager.getMouseWheelDeltaX();
        if (wheelDeltaY !== 0 && shouldZoom(inputManager)) {
          this.zoomOnCursorBy(Math.pow(2, Math.sign(wheelDeltaY) / 8));
          this._editorCamera.onHasCameraChanged();
        } else if (
          wheelDeltaY !== 0 &&
          shouldScrollHorizontally(inputManager)
        ) {
          this.cameraCenterX += wheelDeltaY / this.cameraZoom;
          this._editorCamera.onHasCameraChanged();
        } else if (wheelDeltaX !== 0 || wheelDeltaY !== 0) {
          this.cameraCenterX += wheelDeltaX / this.cameraZoom;
          this.cameraCenterY -= wheelDeltaY / this.cameraZoom;
          this._editorCamera.onHasCameraChanged();
        }

        // Movement with keyboard: zoom in/out.
        if (isControlOrCmdPressed(inputManager)) {
          if (inputManager.wasKeyJustPressed(EQUAL_KEY)) {
            this.zoomBy(zoomInFactor);
          } else if (inputManager.wasKeyJustPressed(MINUS_KEY)) {
            this.zoomBy(zoomOutFactor);
          }
        }

        // TODO Handle touch controls

        // Touch gestures
        const touchIds = getCurrentTouchIdentifiers(inputManager);
        const touchCount = touchIds.length;

        if (touchCount === 0) {
          this._gestureActiveTouchIds = [];
        } else if (!areSameTouchesSet(this._gestureActiveTouchIds, touchIds)) {
          // Start or reinitialize gesture tracking
          this._gestureActiveTouchIds = touchIds.slice();
          if (touchCount === 2) {
            const centroid = getTouchesCentroid(inputManager);
            this._gestureLastCentroidX = centroid.x;
            this._gestureLastCentroidY = centroid.y;
            this._gestureLastDistance = getTouchesDistance(inputManager);
          }
        } else {
          // Process ongoing gesture
          if (touchCount === 2) {
            // Pan: move on the camera plane by centroid delta
            const centroid = getTouchesCentroid(inputManager);

            this.cameraCenterX -=
              (centroid.x - this._gestureLastCentroidX) / this.cameraZoom;
            this.cameraCenterY -=
              (centroid.y - this._gestureLastCentroidY) / this.cameraZoom;

            this._gestureLastCentroidX = centroid.x;
            this._gestureLastCentroidY = centroid.y;

            // Pinch: zoom forward/backward based on distance delta
            const dist = getTouchesDistance(inputManager);
            if (dist !== 0 && this._gestureLastDistance !== 0) {
              this.setCameraZoom(
                (this.cameraZoom * dist) / this._gestureLastDistance
              );
              this._gestureLastDistance = dist;
            }
          }
        }
      } else {
        // Reset gesture tracking when camera control is disabled.
        this._gestureActiveTouchIds = [];
      }

      // Make sure the camera is up to date before we save the cursor position.
      this._editorCamera.updateCamera(currentScene, currentScene.getLayer(''));
      this._lastCursorX = gdjs.evtTools.input.getCursorX(currentScene, '', 0);
      this._lastCursorY = gdjs.evtTools.input.getCursorY(currentScene, '', 0);
    }

    getAnchorX(): float {
      return this.cameraCenterX;
    }

    getAnchorY(): float {
      return this.cameraCenterY;
    }

    getAnchorZ(): float {
      return 0;
    }

    setCameraZoomFromZ(cameraZ: float): void {
      const currentScene = this._editorCamera.editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      setCameraZ(currentScene, cameraZ, '', 0);
      this.setCameraZoom(currentScene.getLayer('').getCameraZoom());
    }

    setCameraZoom(zoom: float): void {
      this.cameraZoom = gdjs.evtTools.common.clamp(zoom, minZoom2D, maxZoom2D);
    }

    /**
     * Zoom and scroll so that the cursor stays on the same position scene-wise.
     */
    private zoomOnCursorBy(zoomFactor: number) {
      const currentScene = this._editorCamera.editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      const beforeZoomCursorX = gdjs.evtTools.input.getCursorX(
        currentScene,
        '',
        0
      );
      const beforeZoomCursorY = gdjs.evtTools.input.getCursorY(
        currentScene,
        '',
        0
      );

      this.setCameraZoom(this.cameraZoom * zoomFactor);
      currentScene.getLayer('').setCameraZoom(this.cameraZoom);

      const afterZoomCursorX = gdjs.evtTools.input.getCursorX(
        currentScene,
        '',
        0
      );
      const afterZoomCursorY = gdjs.evtTools.input.getCursorY(
        currentScene,
        '',
        0
      );

      // Compensate for the cursor change in position
      this.cameraCenterX += beforeZoomCursorX - afterZoomCursorX;
      this.cameraCenterY += beforeZoomCursorY - afterZoomCursorY;
    }

    updateCamera(currentScene: RuntimeScene, layer: RuntimeLayer): void {
      const layerName = layer.getName();
      // Only the camera of the layers is moved on the pixels of the screen:
      // the camera center is kept, so that it doesn't drift when it's moved.
      const runtimeGame = this._editorCamera.editor.getRuntimeGame();
      const pixelRatio = getScreenPixelRatio(runtimeGame);
      layer.setCameraX(
        getCameraCenterOnScreenPixels(
          this.cameraCenterX,
          this.cameraZoom,
          runtimeGame.getGameResolutionWidth(),
          pixelRatio
        )
      );
      layer.setCameraY(
        getCameraCenterOnScreenPixels(
          this.cameraCenterY,
          this.cameraZoom,
          runtimeGame.getGameResolutionHeight(),
          pixelRatio
        )
      );
      layer.setCameraZoom(this.cameraZoom);
      setCameraRotationX(currentScene, 0, layerName, 0);
      setCameraRotationY(currentScene, 0, layerName, 0);
      layer.setCameraRotation(0);
    }

    zoomBy(zoomFactor: float): void {
      this.setCameraZoom(this.cameraZoom * zoomFactor);
      this._editorCamera.onHasCameraChanged();
    }

    resetRotationToTopDown(): void {}

    _getCameraState(): EditorCameraState2D {
      return {
        centerX: this.cameraCenterX,
        centerY: this.cameraCenterY,
        zoom: this.cameraZoom,
      };
    }

    _restoreCameraState(cameraState: EditorCameraState2D): void {
      this.cameraCenterX = cameraState.centerX;
      this.cameraCenterY = cameraState.centerY;
      this.setCameraZoom(cameraState.zoom);
      this._editorCamera.onHasCameraChanged();
    }
  }

  const getCameraZ = (
    runtimeScene: RuntimeScene,
    layerName: string,
    cameraIndex: integer
  ): float => {
    return gdjs.scene3d.camera
      ? gdjs.scene3d.camera.getCameraZ(runtimeScene, layerName, cameraIndex)
      : 0;
  };

  const setCameraZ = (
    runtimeScene: RuntimeScene,
    z: float,
    layerName: string,
    cameraIndex: integer
  ) => {
    if (gdjs.scene3d.camera) {
      gdjs.scene3d.camera.setCameraZ(runtimeScene, z, layerName, cameraIndex);
    }
  };

  const setCameraRotationX = (
    runtimeScene: RuntimeScene,
    angle: float,
    layerName: string,
    cameraIndex: integer
  ) => {
    if (gdjs.scene3d.camera) {
      gdjs.scene3d.camera.setCameraRotationX(
        runtimeScene,
        angle,
        layerName,
        cameraIndex
      );
    }
  };

  const setCameraRotationY = (
    runtimeScene: RuntimeScene,
    angle: float,
    layerName: string,
    cameraIndex: integer
  ) => {
    if (gdjs.scene3d.camera) {
      gdjs.scene3d.camera.setCameraRotationY(
        runtimeScene,
        angle,
        layerName,
        cameraIndex
      );
    }
  };

  const temporaryVector3 = new THREE.Vector3();

  // The material is shared by all the markers, and stays invisible until the
  // icon texture is loaded.
  let hiddenInstanceMarkerMaterial: THREE.SpriteMaterial | null = null;
  let hiddenInstanceMarkerTextureLoadStarted = false;

  const getOrLoadHiddenInstanceMarkerMaterial = (
    game: RuntimeGame
  ): THREE.SpriteMaterial => {
    if (!hiddenInstanceMarkerMaterial) {
      hiddenInstanceMarkerMaterial = new THREE.SpriteMaterial({
        // The marker has a size in the world, based on the size of the object
        // (see `_updateHiddenInstanceMarkers`): like the object, it gets
        // smaller when far away and bigger when close.
        sizeAttenuation: true,
        // The marker is depth-tested: an object between the camera and the
        // hidden instance occludes its marker (the marker is moved towards the
        // camera, out of the instance itself, so the instance can't occlude
        // its own marker - see `_updateHiddenInstanceMarkers`). Writing the
        // depth also protects the marker from the plane showing the 2D
        // objects, which is rendered afterwards (with
        // `renderOrder = Number.MAX_SAFE_INTEGER`).
        depthTest: true,
        depthWrite: true,
        // Discard the fully transparent pixels of the marker, so they don't
        // write the depth (which would punch an invisible rectangle in the
        // plane showing the 2D objects, rendered afterwards).
        alphaTest: 0.1,
        transparent: true,
        // Nothing to show until the icon texture is loaded.
        visible: false,
        fog: false,
      });
    }
    if (!hiddenInstanceMarkerTextureLoadStarted) {
      hiddenInstanceMarkerTextureLoadStarted = true;

      const url = getSvgIconUrl(game, 'InGameEditor-HiddenInstanceIcon');
      if (url) {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => {
          if (!hiddenInstanceMarkerMaterial) return;

          // Rasterize the SVG at a fixed resolution (its intrinsic size is
          // small), so the texture stays crisp at the biggest marker sizes.
          const size = 128;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (!context) return;
          context.drawImage(image, 0, 0, size, size);

          hiddenInstanceMarkerMaterial.map = new THREE.CanvasTexture(canvas);
          hiddenInstanceMarkerMaterial.visible = true;
          hiddenInstanceMarkerMaterial.needsUpdate = true;
        };
        image.src = url;
      }
    }
    return hiddenInstanceMarkerMaterial;
  };

  const makeHiddenInstanceMarker = (game: RuntimeGame): THREE.Sprite => {
    const marker = new THREE.Sprite(
      getOrLoadHiddenInstanceMarkerMaterial(game)
    );
    // Never picked by the editor raycasts (used to select objects).
    marker.raycast = () => {};
    return marker;
  };

  interface ObjectSelectionBoxHelper {
    update(): void;
    setVisible(visible: boolean): void;
    setLayer(layer: number): void;
    /** @param instanceState A combination of `instanceStateFlag`. */
    setInstanceState(instanceState: number): void;
  }
  class ObjectSelectionBoxHelper3D implements ObjectSelectionBoxHelper {
    editor: gdjs.InGameEditor;
    object: gdjs.RuntimeObject;
    dummyObject3DForObject2D: THREE.Object3D | null = null;
    boxHelper: THREE.BoxHelper;
    container: THREE.Group;
    isVisible: boolean = false;

    constructor(editor: gdjs.InGameEditor, object: gdjs.RuntimeObject) {
      this.editor = editor;
      this.object = object;

      let threeObject = object.get3DRendererObject();
      if (!threeObject) {
        threeObject = new THREE.Group();
        threeObject.add(
          new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial()
          )
        );
        this.dummyObject3DForObject2D = threeObject;
      }
      // Use a group to invert the Y-axis as the GDevelop Y axis is inverted
      // compared to Three.js. This is somehow necessary because the position
      // of the BoxHelper is always (0, 0, 0) and the geometry is hard to manipulate.
      this.container = new THREE.Group();
      this.container.rotation.order = 'ZYX';
      this.boxHelper = new THREE.BoxHelper(threeObject, '#f2a63c');
      this.boxHelper.rotation.order = 'ZYX';
      this.boxHelper.material.depthTest = false;
      this.boxHelper.material.fog = false;
      // Transparent objects are always drawn after opaque ones: the box must be
      // one of them to be drawn last, over roads or water.
      this.boxHelper.material.transparent = true;
      this.boxHelper.renderOrder = Number.MAX_SAFE_INTEGER;
      this.container.add(this.boxHelper);
    }

    update(): void {
      const worldScale = this.object
        .getRuntimeScene()
        .getRenderer3DWorldScale();
      if (this.dummyObject3DForObject2D) {
        const aabb: AABB3D = {
          min: [0, 0, 0],
          max: [0, 0, 0],
        };
        getInstanceAABB(this.object, aabb);
        this.dummyObject3DForObject2D.position.set(
          (aabb.min[0] + aabb.max[0]) / 2,
          -(aabb.min[1] + aabb.max[1]) / 2,
          0
        );
        this.dummyObject3DForObject2D.scale.set(
          aabb.max[0] - aabb.min[0] + 2,
          aabb.max[1] - aabb.min[1] + 2,
          0
        );
        this.container.scale.set(1, -1, 1);
      } else {
        this.container.scale.set(worldScale, -worldScale, worldScale);
      }
      this.boxHelper.update();
    }

    setVisible(visible: boolean): void {
      if (visible === this.isVisible) {
        return;
      }
      this.isVisible = visible;
      if (visible) {
        const currentScene = this.editor.getCurrentScene();
        if (!currentScene) return;

        const objectLayer = this.editor.getEditorLayer(this.object.getLayer());
        if (!objectLayer) return;

        const threeGroup = objectLayer.getRenderer().getThreeGroup();
        if (!threeGroup) return;
        threeGroup.add(this.container);
      } else {
        this.container.removeFromParent();
      }
    }

    setLayer(layer: number): void {
      this.boxHelper.layers.set(layer);
    }

    setInstanceState(instanceState: number): void {
      this.boxHelper.material.color.set(
        instanceWireframeColor[instanceState] || '#aaaaaa'
      );
      this.boxHelper.material.needsUpdate = true;
    }
  }

  class ObjectSelectionBoxHelper2D implements ObjectSelectionBoxHelper {
    editor: gdjs.InGameEditor;
    object: gdjs.RuntimeObject;
    area: gdjs.InGameEditor.ThreeSquare;
    isVisible: boolean = false;

    constructor(editor: gdjs.InGameEditor, object: gdjs.RuntimeObject) {
      this.editor = editor;
      this.object = object;
      this.area = new gdjs.InGameEditor.ThreeSquare(
        0x6868e8,
        0.3,
        0x6868e8,
        0.8
      );
    }

    update(): void {
      // Is it usefull?
      const worldScale = this.object
        .getRuntimeScene()
        .getRenderer3DWorldScale();
      this.area.scale.set(worldScale, -worldScale, worldScale);

      const aabb: AABB3D = {
        min: [0, 0, 0],
        max: [0, 0, 0],
      };
      getInstanceAABB(this.object, aabb);
      let minX = aabb.min[0];
      let minY = aabb.min[1];
      let maxX = aabb.max[0];
      let maxY = aabb.max[1];
      this.area.position.x = (minX + maxX) / 2;
      this.area.position.y = (minY + maxY) / 2;
      this.area.scale.x = maxX - minX;
      this.area.scale.y = maxY - minY;
    }

    setVisible(visible: boolean): void {
      if (visible === this.isVisible) {
        return;
      }
      this.isVisible = visible;
      if (visible) {
        const currentScene = this.editor.getCurrentScene();
        if (!currentScene) return;

        const topVisibleLayer = this.editor.getTopVisibleLayer();
        if (!topVisibleLayer) return;

        const threeGroup = topVisibleLayer.getRenderer().getThreeGroup();
        if (!threeGroup) return;
        threeGroup.add(this.area);
      } else {
        this.area.removeFromParent();
      }
    }

    setLayer(layer: number): void {
      for (const child of this.area.children) {
        child.layers.set(layer);
      }
    }

    setInstanceState(instanceState: number): void {
      // Same styles as the legacy 2D editor: a strong color filling the whole
      // instance area is tiring for the eyes when moving the cursor over
      // large instances like backgrounds.
      if (instanceState & instanceStateFlag.selected) {
        const color =
          instanceState & instanceStateFlag.locked ? '#bc5753' : '#6868e8';
        this.area.setFillColor(color);
        this.area.setFillOpacity(0.24);
        this.area.setStrokeColor(color);
        this.area.setStrokeOpacity(0.8);
      } else {
        this.area.setFillColor('#eeeeff');
        this.area.setFillOpacity(0.08);
        this.area.setStrokeColor('#000000');
        this.area.setStrokeOpacity(0.8);
      }
    }
  }

  interface SelectionControls {
    step(): void;

    getTransformControlsMode(): 'translate' | 'rotate' | 'scale';

    setTransformControlsMode(mode: 'translate' | 'rotate' | 'scale'): void;

    isHovered(): boolean;

    forceUpdate(): void;

    shouldDragSelectedObject(): boolean;

    update(): void;

    remove(): void;

    isShown(): boolean;

    hasActuallyMoved(): boolean;
  }

  class SelectionControls3D implements SelectionControls {
    private editor: InGameEditor;
    object: gdjs.RuntimeObject | null = null;
    dummyThreeObject: THREE.Object3D = new THREE.Object3D();
    threeTransformControls: THREE_ADDONS.TransformControls | null = null;
    private _transformControlsMode: 'translate' | 'rotate' | 'scale' =
      'translate';
    private _isShown = false;

    private _selectionControlsMovementTotalDelta: SelectionMovement3D | null =
      null;
    private _hasActuallyMoved = false;
    private _wasMovingLastFrame = false;
    private _objectMover: ObjectMover3D;

    _draggedSelectedObject: gdjs.RuntimeObject | null = null;
    private _objectToDuplicateOnDrag: gdjs.RuntimeObject | null = null;
    private _draggedSelectedObjectInitialX: float = 0;
    private _draggedSelectedObjectInitialY: float = 0;
    private _draggedSelectedObjectInitialZ: float = 0;
    private _draggedSelectedObjectTotalDelta: SelectionMovement3D = {
      translationX: 0,
      translationY: 0,
      translationZ: 0,
      rotation: null,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
    };

    constructor(editor: InGameEditor, objectMover: ObjectMover3D) {
      this.editor = editor;
      this._objectMover = objectMover;
    }

    step(): void {
      this._handleSelectedObjectDragging();

      if (
        this._wasMovingLastFrame &&
        !this._selectionControlsMovementTotalDelta
      ) {
        const changeHappened = this._objectMover.endMove();
        this.editor._sendSelectionUpdate({
          hasSelectedObjectBeenModified: changeHappened,
        });
      }

      // Start moving the selection.
      if (
        !this._wasMovingLastFrame &&
        this._selectionControlsMovementTotalDelta
      ) {
        this._objectMover.startMove();
      }

      // Move the selection.
      if (this._selectionControlsMovementTotalDelta) {
        this._objectMover.move(
          this.editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
          this._selectionControlsMovementTotalDelta
        );
      }

      this._wasMovingLastFrame = !!this._selectionControlsMovementTotalDelta;
      if (!this._selectionControlsMovementTotalDelta) {
        this._hasActuallyMoved = false;
      }
    }

    getTransformControlsMode(): 'translate' | 'rotate' | 'scale' {
      return this._transformControlsMode;
    }

    setTransformControlsMode(mode: 'translate' | 'rotate' | 'scale'): void {
      this._transformControlsMode = mode;
      if (!this._isShown || !this.threeTransformControls) {
        return;
      }
      this.threeTransformControls.mode = mode;

      const lastEditableSelectedObject = this.editor.getLastSelectedObject({
        ignoreIf: (object) =>
          this.editor.isInstanceLocked(object) ||
          this.editor.isInstanceSealed(object),
      });
      if (!lastEditableSelectedObject) {
        return;
      }
      const threeObject = lastEditableSelectedObject.get3DRendererObject();
      if (!threeObject) {
        return;
      }
      this.dummyThreeObject.rotation.copy(threeObject.rotation);
      if (this._transformControlsMode === 'rotate') {
        this.dummyThreeObject.rotation.y = -this.dummyThreeObject.rotation.y;
        this.dummyThreeObject.rotation.z = -this.dummyThreeObject.rotation.z;
      }
    }

    isHovered(): boolean {
      return (
        !!this.threeTransformControls && !!this.threeTransformControls.axis
      );
    }

    forceUpdate(): void {
      // Don't recreate the selection controls while they are being dragged: the
      // editor can send updated instances at the very moment a drag starts (for
      // example, a property field committing its value when it loses focus
      // because the user clicked on the gizmo), and recreating the controls
      // would cancel the drag.
      if (this.threeTransformControls && this.threeTransformControls.dragging) {
        return;
      }
      if (this._isShown) {
        this.remove();
      }
      this.update();
    }

    shouldDragSelectedObject(): boolean {
      const inputManager = this.editor.getRuntimeGame().getInputManager();
      return (
        !this.editor.isLeftMouseButtonCaptured() &&
        isControlOrCmdPressed(inputManager) &&
        (!this.isShown() ||
          !this.threeTransformControls ||
          !this.threeTransformControls.dragging)
      );
    }

    update(): void {
      const inputManager = this.editor.getRuntimeGame().getInputManager();
      const currentScene = this.editor.getCurrentScene();
      if (!currentScene) return;

      const touchIds = getCurrentTouchIdentifiers(inputManager);
      const hasMultipleTouches = touchIds.length >= 2;

      // Selection controls are shown on the last object that can be manipulated
      // (and if none, selection controls are not shown).
      const lastEditableSelectedObject = this.editor.getLastSelectedObject({
        ignoreIf: (object) =>
          this.editor.isInstanceLocked(object) ||
          this.editor.isInstanceSealed(object),
      });

      // Space or multiple touches will hide the selection controls as they are
      // used to move the camera.
      const shouldHideSelectionControls =
        isSpacePressed(inputManager) ||
        hasMultipleTouches ||
        this.editor.isLeftMouseButtonCaptured();

      // Remove the selection controls if the last selected object has changed
      // or if nothing movable is selected.
      if (
        this._isShown &&
        (!lastEditableSelectedObject ||
          (lastEditableSelectedObject &&
            this.object !== lastEditableSelectedObject) ||
          this.shouldDragSelectedObject() ||
          shouldHideSelectionControls)
      ) {
        this.remove();
      }

      // Create the selection controls on the last object that can be manipulated.
      if (
        lastEditableSelectedObject &&
        !this._isShown &&
        !this.shouldDragSelectedObject() &&
        !shouldHideSelectionControls &&
        lastEditableSelectedObject.get3DRendererObject()
      ) {
        const cameraLayer = this.editor._getCameraLayer(
          lastEditableSelectedObject.getLayer()
        );
        if (cameraLayer) {
          const runtimeLayerRender = cameraLayer
            ? cameraLayer.getRenderer()
            : null;
          const threeCamera = runtimeLayerRender
            ? runtimeLayerRender.getThreeCamera()
            : null;
          const threeScene = runtimeLayerRender
            ? runtimeLayerRender.getThreeScene()
            : null;
          if (threeCamera && threeScene) {
            // Create and attach the transform controls. It is attached to a dummy object
            // to avoid the controls to directly move the runtime object (we handle this
            // manually).
            const threeTransformControls = new THREE_ADDONS.TransformControls(
              threeCamera,
              this.editor.getRuntimeGame().getRenderer().getCanvas() ||
                undefined
            );
            patchAxesOnTransformControlsGizmos(threeTransformControls);
            patchColorsOnTransformControlsGizmos(threeTransformControls);
            patchNegativeAxisHandlesOnTransformControlsGizmos(
              threeTransformControls
            );
            patchAxisGuideLinesOnTransformControlsGizmos(
              threeTransformControls
            );

            threeTransformControls.getHelper().rotation.order = 'ZYX';
            const currentScene = this.editor.getCurrentScene();
            const worldScale = currentScene
              ? currentScene.getRenderer3DWorldScale()
              : 1;
            threeTransformControls
              .getHelper()
              .scale.set(worldScale, -worldScale, worldScale);
            threeTransformControls.mode = this._transformControlsMode;
            threeTransformControls.getHelper().traverse((obj) => {
              // To be detected correctly by OutlinePass.
              // @ts-ignore
              obj.isTransformControls = true;
            });

            // The dummy object is an invisible object that is the one moved by the transform
            // controls.
            this._updateDummyLocation(
              this.dummyThreeObject,
              lastEditableSelectedObject,
              threeTransformControls
            );
            threeScene.add(this.dummyThreeObject);

            threeTransformControls.attach(this.dummyThreeObject);
            threeScene.add(threeTransformControls.getHelper());

            // Keep track of the movement so the editor can apply it to the selection.
            let initialObjectX = 0;
            let initialObjectY = 0;
            let initialObjectZ = 0;
            let initialObjectWidth = 0;
            let initialObjectHeight = 0;
            let initialObjectDepth = 0;
            const initialDummyPosition = new THREE.Vector3();
            const initialDummyRotation = new THREE.Euler();
            const initialDummyQuaternion = new THREE.Quaternion();
            const invertedInitialDummyQuaternion = new THREE.Quaternion();
            const selectionRotation: SelectionRotation = {
              quaternion: new THREE.Quaternion(),
              pivot: [0, 0, 0],
            };
            const initialDummyScale = new THREE.Vector3();
            const scaleDragWorldPosition = new THREE.Vector3();
            const scaleDragWorldQuaternion = new THREE.Quaternion();
            const scaleDragWorldScale = new THREE.Vector3();
            const scaleDragLocalStart = new THREE.Vector3();
            const scaleDragLocalEnd = new THREE.Vector3();
            threeTransformControls.addEventListener('change', (e) => {
              if (!threeTransformControls.dragging) {
                this._selectionControlsMovementTotalDelta = null;

                this._updateDummyLocation(
                  this.dummyThreeObject,
                  lastEditableSelectedObject,
                  threeTransformControls
                );
                // Reset the initial position to the current position, so that
                // it's ready to be dragged again.
                initialObjectX = lastEditableSelectedObject.getX();
                initialObjectY = lastEditableSelectedObject.getY();
                initialObjectZ = is3D(lastEditableSelectedObject)
                  ? lastEditableSelectedObject.getZ()
                  : 0;
                initialObjectWidth = lastEditableSelectedObject.getWidth();
                initialObjectHeight = lastEditableSelectedObject.getHeight();
                initialObjectDepth = is3D(lastEditableSelectedObject)
                  ? lastEditableSelectedObject.getDepth()
                  : 0;
                initialDummyPosition.copy(this.dummyThreeObject.position);
                initialDummyRotation.copy(this.dummyThreeObject.rotation);
                initialDummyQuaternion.copy(this.dummyThreeObject.quaternion);
                initialDummyScale.copy(this.dummyThreeObject.scale);
                return;
              }

              const editorGrid = this.editor.getEditorGrid();
              const isRotating = this._transformControlsMode === 'rotate';
              let translationX = isRotating
                ? 0
                : this.dummyThreeObject.position.x - initialDummyPosition.x;
              let translationY = isRotating
                ? 0
                : this.dummyThreeObject.position.y - initialDummyPosition.y;
              let translationZ = isRotating
                ? 0
                : this.dummyThreeObject.position.z - initialDummyPosition.z;
              if (
                this._transformControlsMode === 'translate' &&
                threeTransformControls.axis
              ) {
                if (threeTransformControls.axis === 'XYZ') {
                  // We need to override the translation vector because
                  // `threeTransformControls` don't know that the selection
                  // must be excluded when looking for the cursor position.
                  let isIntersectionFound = false;
                  let intersectionX: float = 0;
                  let intersectionY: float = 0;
                  let intersectionZ: float = 0;
                  if (is3D(lastEditableSelectedObject)) {
                    const cursor = this.editor._getCursorIn3D(
                      this.editor.getSelectedObjects() as Array<RuntimeObject>
                    );
                    if (cursor) {
                      isIntersectionFound = true;
                      [intersectionX, intersectionY, intersectionZ] = cursor;
                    }
                  } else {
                    const projectedCursor = this.editor._getProjectedCursor();
                    if (projectedCursor) {
                      isIntersectionFound = true;
                      [intersectionX, intersectionY] = projectedCursor;
                    }
                  }
                  if (isIntersectionFound) {
                    translationX = intersectionX - initialObjectX;
                    translationY = intersectionY - initialObjectY;
                    translationZ = intersectionZ - initialObjectZ;
                  } else {
                    translationX = 0;
                    translationY = 0;
                    translationZ = 0;
                  }
                }
                const isMovingOnX = threeTransformControls.axis.includes('X');
                const isMovingOnY = threeTransformControls.axis.includes('Y');
                const isMovingOnZ = threeTransformControls.axis.includes('Z');
                if (editorGrid.isSnappingEnabled(inputManager)) {
                  if (isMovingOnX) {
                    translationX =
                      editorGrid.getSnappedX(initialObjectX + translationX) -
                      initialObjectX;
                  }
                  if (isMovingOnY) {
                    translationY =
                      editorGrid.getSnappedY(initialObjectY + translationY) -
                      initialObjectY;
                  }
                  if (isMovingOnZ) {
                    translationZ =
                      editorGrid.getSnappedZ(initialObjectZ + translationZ) -
                      initialObjectZ;
                  }
                }
              }
              // 0.2 = 20% of the movement speed (Three.js transform controls scaling is too fast)
              const scaleDamping =
                threeTransformControls.axis &&
                threeTransformControls.axis.length === 1
                  ? 1
                  : 0.2;
              let scaleX =
                1 +
                (this.dummyThreeObject.scale.x / initialDummyScale.x - 1) *
                  scaleDamping;
              let scaleY =
                1 +
                (this.dummyThreeObject.scale.y / initialDummyScale.y - 1) *
                  scaleDamping;
              let scaleZ =
                1 +
                (this.dummyThreeObject.scale.z / initialDummyScale.z - 1) *
                  scaleDamping;
              if (
                this._transformControlsMode === 'scale' &&
                threeTransformControls.axis &&
                editorGrid.isSnappingEnabled(inputManager)
              ) {
                // Three.js computes the scale as a ratio of the pointer distances
                // to the gizmo, which barely changes the size of small objects.
                // Use the pointer movement in the object local axes instead.
                // The pointer positions are in the Three.js world, so they are
                // converted back to scene units with the world scale.
                const { pointStart, pointEnd } = threeTransformControls as any;
                this.dummyThreeObject.matrixWorld.decompose(
                  scaleDragWorldPosition,
                  scaleDragWorldQuaternion,
                  scaleDragWorldScale
                );
                scaleDragWorldQuaternion.invert();
                scaleDragLocalStart
                  .copy(pointStart)
                  .applyQuaternion(scaleDragWorldQuaternion)
                  .multiplyScalar(worldScale);
                scaleDragLocalEnd
                  .copy(pointEnd)
                  .applyQuaternion(scaleDragWorldQuaternion)
                  .multiplyScalar(worldScale);
                // Moving away from the gizmo center enlarges the object,
                // whichever side of the axis the handle is on.
                const getSizeDelta = (start: float, end: float) =>
                  (end - start) * (start < 0 ? -1 : 1);
                const uniformSizeDelta =
                  ((pointEnd as THREE.Vector3).length() -
                    (pointStart as THREE.Vector3).length()) *
                  worldScale;
                const isUniform = threeTransformControls.axis === 'XYZ';

                // The scale gizmo is anchored on the object origin, so snap the
                // opposite edge on the grid (like the 2D editor resize handles).
                const getSnappedScaleX = () =>
                  getScaleSnappedOnGrid(
                    initialObjectX,
                    initialObjectWidth,
                    isUniform
                      ? uniformSizeDelta
                      : getSizeDelta(
                          scaleDragLocalStart.x,
                          scaleDragLocalEnd.x
                        ),
                    editorGrid.gridWidth,
                    (x) => editorGrid.getSnappedX(x)
                  );
                const getSnappedScaleY = () =>
                  getScaleSnappedOnGrid(
                    initialObjectY,
                    initialObjectHeight,
                    isUniform
                      ? uniformSizeDelta
                      : getSizeDelta(
                          scaleDragLocalStart.y,
                          scaleDragLocalEnd.y
                        ),
                    editorGrid.gridHeight,
                    (y) => editorGrid.getSnappedY(y)
                  );
                const getSnappedScaleZ = () =>
                  getScaleSnappedOnGrid(
                    initialObjectZ,
                    initialObjectDepth,
                    isUniform
                      ? uniformSizeDelta
                      : getSizeDelta(
                          scaleDragLocalStart.z,
                          scaleDragLocalEnd.z
                        ),
                    editorGrid.gridDepth,
                    (z) => editorGrid.getSnappedZ(z)
                  );
                if (isUniform) {
                  // Uniform scaling: like the 2D proportional resize, snap the
                  // biggest side and apply the same ratio to the others.
                  const uniformScale =
                    initialObjectWidth >= initialObjectHeight &&
                    initialObjectWidth >= initialObjectDepth
                      ? getSnappedScaleX()
                      : initialObjectHeight >= initialObjectDepth
                        ? getSnappedScaleY()
                        : getSnappedScaleZ();
                  scaleX = uniformScale;
                  scaleY = uniformScale;
                  scaleZ = uniformScale;
                } else {
                  if (threeTransformControls.axis.includes('X')) {
                    scaleX = getSnappedScaleX();
                  }
                  if (threeTransformControls.axis.includes('Y')) {
                    scaleY = getSnappedScaleY();
                  }
                  if (threeTransformControls.axis.includes('Z')) {
                    scaleZ = getSnappedScaleZ();
                  }
                }
              }
              let rotation: SelectionRotation | null = null;
              if (
                isRotating &&
                !this.dummyThreeObject.quaternion.equals(initialDummyQuaternion)
              ) {
                // The dummy rotation is the object rotation with the Y and Z
                // angles negated (see _updateDummyLocation), which is the
                // object rotation mirrored on the X axis. The rotation done by
                // the gizmo on the dummy is mirrored back the same way: the
                // axis is mirrored and the angle is negated.
                const { quaternion, pivot } = selectionRotation;
                quaternion
                  .copy(this.dummyThreeObject.quaternion)
                  .multiply(
                    invertedInitialDummyQuaternion
                      .copy(initialDummyQuaternion)
                      .invert()
                  );
                quaternion.set(
                  quaternion.x,
                  -quaternion.y,
                  -quaternion.z,
                  quaternion.w
                );
                pivot[0] = this.dummyThreeObject.position.x;
                pivot[1] = this.dummyThreeObject.position.y;
                pivot[2] = this.dummyThreeObject.position.z;
                rotation = selectionRotation;
              }
              this._selectionControlsMovementTotalDelta = {
                translationX,
                translationY,
                translationZ,
                rotation,
                scaleX,
                scaleY,
                scaleZ,
              };

              this._hasActuallyMoved =
                this._hasActuallyMoved ||
                !this.dummyThreeObject.position.equals(initialDummyPosition) ||
                !this.dummyThreeObject.rotation.equals(initialDummyRotation) ||
                !this.dummyThreeObject.scale.equals(initialDummyScale);
            });

            this.object = lastEditableSelectedObject;
            this.threeTransformControls = threeTransformControls;
            this._isShown = true;
          }
        }
      }

      if (
        lastEditableSelectedObject &&
        this._isShown &&
        this.threeTransformControls &&
        !this.editor._draggedNewObject &&
        !this._draggedSelectedObject
      ) {
        if (
          this._transformControlsMode === 'rotate' &&
          !this.threeTransformControls.dragging
        ) {
          this._updateDummyRotationPivot(this.dummyThreeObject);
        }

        // Update the rotation snap.
        const shouldSnap =
          this._transformControlsMode === 'rotate' &&
          isAltPressed(inputManager);
        const rotationSnap = shouldSnap
          ? gdjs.toRad(ROTATION_SNAP_DEGREES)
          : null;

        this.threeTransformControls.setRotationSnap(rotationSnap);

        // Update the grid.
        const editorGrid = this.editor.getEditorGrid();
        const axis = this.threeTransformControls.axis;
        if (axis) {
          const isMovingOnX = axis ? axis.includes('X') : false;
          const isMovingOnY = axis ? axis.includes('Y') : false;
          const isMovingOnZ = axis ? axis.includes('Z') : false;
          let gridNormal: 'X' | 'Y' | 'Z' = 'Z';
          if (isMovingOnZ) {
            if (!isMovingOnX && !isMovingOnY) {
              // Choose the plan that faces the camera.
              const cameraRotation = Math.abs(
                gdjs.evtTools.common.angleDifference(
                  this.editor._getEditorCamera().getRotationAngle(),
                  0
                )
              );
              if (cameraRotation <= 45 || cameraRotation > 135) {
                gridNormal = 'Y';
              } else {
                gridNormal = 'X';
              }
            } else if (!isMovingOnX) {
              gridNormal = 'X';
            } else if (!isMovingOnY) {
              gridNormal = 'Y';
            }
          }
          editorGrid.setNormal(gridNormal);
        }
        editorGrid.setPosition(
          lastEditableSelectedObject.getX(),
          lastEditableSelectedObject.getY(),
          is3D(lastEditableSelectedObject)
            ? lastEditableSelectedObject.getZ()
            : 0
        );
        const cameraLayer = this.editor._getCameraLayer(
          lastEditableSelectedObject.getLayer()
        );
        const threeScene = cameraLayer
          ? cameraLayer.getRenderer().getThreeScene()
          : null;
        if (threeScene) {
          editorGrid.setTreeScene(threeScene);
        }
        editorGrid.setVisible(
          this._transformControlsMode === 'translate' ||
            this._transformControlsMode === 'scale'
        );
      }
    }

    remove(): void {
      if (!this._isShown || !this.threeTransformControls) {
        return;
      }
      this.threeTransformControls.detach();
      this.threeTransformControls.getHelper().removeFromParent();
      // Detaching is not enough: the controls keep their pointer event listeners
      // on the canvas until disposed. Without this, every removed controls would
      // keep handling (and raycasting on) all the pointer events, making the
      // editor slower and slower and interfering with the new controls.
      this.threeTransformControls.dispose();
      // Controls removed while dragged, by a second finger or Space to move the
      // view, never tell the drag ended: end the move to send it to the IDE.
      this._selectionControlsMovementTotalDelta = null;
      this.dummyThreeObject.removeFromParent();
      this.editor.getEditorGrid().setVisible(false);
      this._isShown = false;
    }

    isShown(): boolean {
      return this._isShown;
    }

    private _updateDummyLocation(
      dummyThreeObject: THREE.Object3D,
      lastEditableSelectedObject: gdjs.RuntimeObject,
      threeTransformControls: THREE_ADDONS.TransformControls
    ) {
      const threeObject = lastEditableSelectedObject.get3DRendererObject();
      if (!threeObject) return;
      dummyThreeObject.position.copy(threeObject.position);
      dummyThreeObject.rotation.copy(threeObject.rotation);
      dummyThreeObject.scale.copy(threeObject.scale);
      if (this._transformControlsMode === 'rotate') {
        // This is only done for the rotate mode because it messes with the
        // orientation of the scale mode.
        dummyThreeObject.rotation.y = -dummyThreeObject.rotation.y;
        dummyThreeObject.rotation.z = -dummyThreeObject.rotation.z;

        this._updateDummyRotationPivot(dummyThreeObject);
      } else {
        dummyThreeObject.position.set(
          lastEditableSelectedObject.getX(),
          lastEditableSelectedObject.getY(),
          is3D(lastEditableSelectedObject)
            ? lastEditableSelectedObject.getZ()
            : 0
        );
      }
    }

    /**
     * The whole selection rotates around the average of the center points of
     * its objects, so the rotation gizmo is shown there. Unlike the center of
     * the selection bounds, it stays at the same place after a rotation.
     */
    private _updateDummyRotationPivot(dummyThreeObject: THREE.Object3D) {
      let centerX = 0;
      let centerY = 0;
      let centerZ = 0;
      let objectsCount = 0;
      for (const object of this.editor.getSelectedObjects()) {
        if (this.editor.isInstanceLocked(object)) {
          continue;
        }
        centerX += object.getCenterXInScene();
        centerY += object.getCenterYInScene();
        centerZ += is3D(object) ? object.getCenterZInScene() : 0;
        objectsCount++;
      }
      if (objectsCount === 0) return;
      dummyThreeObject.position.set(
        centerX / objectsCount,
        centerY / objectsCount,
        centerZ / objectsCount
      );
    }

    hasActuallyMoved(): boolean {
      return this._hasActuallyMoved;
    }

    private _handleSelectedObjectDragging(): void {
      const inputManager = this.editor.getRuntimeGame().getInputManager();

      // Always check first if we should end an existing drag.
      if (
        this._draggedSelectedObject &&
        (inputManager.isMouseButtonReleased(0) ||
          !this.shouldDragSelectedObject())
      ) {
        this._draggedSelectedObject = null;
        const changeHappened = this._objectMover.endMove();
        this.editor._sendSelectionUpdate({
          hasSelectedObjectBeenModified: changeHappened,
        });
      }

      if (
        !inputManager.isMouseButtonPressed(0) ||
        !this.shouldDragSelectedObject()
      ) {
        this._objectToDuplicateOnDrag = null;
      }

      // Inspect then if a drag should be started or continued.
      if (!this.shouldDragSelectedObject()) {
        // We can early return as the rest is not applicable (we've already checked
        // if a drag should be ended).
        return;
      }
      if (!this.editor.getCurrentScene()) return;
      const editedInstanceContainer = this.editor.getEditedInstanceContainer();
      if (!editedInstanceContainer) return;

      if (
        inputManager.isMouseButtonPressed(0) &&
        !this._draggedSelectedObject
      ) {
        if (!this._objectToDuplicateOnDrag) {
          const objectUnderCursor = this.editor.getObjectUnderCursor();
          if (
            objectUnderCursor &&
            this.editor.getSelectedObjects().includes(objectUnderCursor)
          ) {
            this._objectToDuplicateOnDrag = objectUnderCursor;
          }
        }
        // Only duplicate once the cursor has moved, to avoid silently
        // stacking a copy on the original with a Ctrl+click.
        if (
          this._objectToDuplicateOnDrag &&
          !this.editor._leftCursorButtonWatcher.hasCursorStayedStillWhilePressed(
            { toleranceRadius: 3 }
          )
        ) {
          const object = this.editor._duplicateSelectedObjects(
            this._objectToDuplicateOnDrag
          );
          this._objectToDuplicateOnDrag = null;
          if (!object) {
            return;
          }
          this._draggedSelectedObject = object;
          this._draggedSelectedObjectInitialX = object.getX();
          this._draggedSelectedObjectInitialY = object.getY();
          this._draggedSelectedObjectInitialZ = is3D(object)
            ? object.getZ()
            : 0;
          this._objectMover.startMove();
        }
      }

      // Continue an existing drag.
      if (!this._draggedSelectedObject) {
        return;
      }

      let isIntersectionFound = false;
      let intersectionX: float = 0;
      let intersectionY: float = 0;
      let intersectionZ: float = 0;
      if (is3D(this._draggedSelectedObject)) {
        const cursor = this.editor._getCursorIn3D(
          this.editor.getSelectedObjects() as Array<gdjs.RuntimeObject>
        );
        if (cursor) {
          isIntersectionFound = true;
          [intersectionX, intersectionY, intersectionZ] = cursor;
        }
      } else {
        const projectedCursor = this.editor._getProjectedCursor();
        if (projectedCursor) {
          isIntersectionFound = true;
          [intersectionX, intersectionY] = projectedCursor;
        }
      }
      const editorGrid = this.editor.getEditorGrid();
      if (isIntersectionFound) {
        editorGrid.setNormal('Z');
        editorGrid.setPosition(intersectionX, intersectionY, intersectionZ);
        const cameraLayer = this.editor._getCameraLayer(
          this._draggedSelectedObject.getLayer()
        );
        const threeScene = cameraLayer
          ? cameraLayer.getRenderer().getThreeScene()
          : null;
        if (threeScene) {
          editorGrid.setTreeScene(threeScene);
        }
        editorGrid.setVisible(true);
        if (editorGrid.isSnappingEnabled(inputManager)) {
          intersectionX = editorGrid.getSnappedX(intersectionX);
          intersectionY = editorGrid.getSnappedY(intersectionY);
        }
        this._draggedSelectedObjectTotalDelta.translationX =
          intersectionX - this._draggedSelectedObjectInitialX;
        this._draggedSelectedObjectTotalDelta.translationY =
          intersectionY - this._draggedSelectedObjectInitialY;
        this._draggedSelectedObjectTotalDelta.translationZ =
          intersectionZ - this._draggedSelectedObjectInitialZ;
      } else {
        this._draggedSelectedObjectTotalDelta.translationX = 0;
        this._draggedSelectedObjectTotalDelta.translationY = 0;
        this._draggedSelectedObjectTotalDelta.translationZ = 0;
      }
      this._objectMover.move(
        this.editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
        this._draggedSelectedObjectTotalDelta
      );
    }
  }

  class SelectionControls2D implements SelectionControls {
    private editor: InGameEditor;
    private _isShown = false;
    private selectionHandle: SelectionHandle2D;
    private _objectMover: ObjectMover2D;
    private wasLeftKeyPressed = false;
    private wasRightKeyPressed = false;
    private wasUpKeyPressed = false;
    private wasDownKeyPressed = false;
    private oldDirectionX = 0;
    private oldDirectionY = 0;
    private translationX = 0;
    private translationY = 0;
    private movingFrames = 0;

    constructor(editor: InGameEditor, objectMover2D: ObjectMover2D) {
      this.editor = editor;
      this._objectMover = objectMover2D;
      this.selectionHandle = new SelectionHandle2D(objectMover2D);
    }

    /**
     * Return the Three.js object showing the handles of the selection.
     */
    getThreeObject(): THREE.Object3D {
      return this.selectionHandle;
    }

    step() {
      this.selectionHandle.step(this.editor);
    }

    getTransformControlsMode(): 'scale' | 'translate' | 'rotate' {
      return 'translate';
    }

    setTransformControlsMode(mode: 'scale' | 'translate' | 'rotate'): void {}

    isHovered(): boolean {
      return (
        this.selectionHandle.isHovered || this.selectionHandle.state !== 'idle'
      );
    }

    forceUpdate(): void {
      if (this._isShown) {
        this.remove();
      }
      this.update();
    }

    shouldDragSelectedObject(): boolean {
      const inputManager = this.editor.getRuntimeGame().getInputManager();
      return (
        !this.editor.isLeftMouseButtonCaptured() &&
        isControlOrCmdPressed(inputManager) &&
        this.selectionHandle.state === 'idle'
      );
    }

    update(): void {
      const currentScene = this.editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      const topVisibleLayer = this.editor.getTopVisibleLayer();
      if (!topVisibleLayer) {
        return;
      }
      const runtimeLayerRender = topVisibleLayer
        ? topVisibleLayer.getRenderer()
        : null;
      const threeCamera = runtimeLayerRender
        ? runtimeLayerRender.getThreeCamera()
        : null;
      const threeScene = runtimeLayerRender
        ? runtimeLayerRender.getThreeScene()
        : null;
      if (!threeCamera || !threeScene) {
        return;
      }

      this.updateGrid();

      const selectedObjects = this.editor.getSelectedObjects();
      if (selectedObjects.length === 0) {
        this.remove();
        return;
      }
      threeScene.add(this.selectionHandle);
      this._isShown = true;

      this.handleArrowKeys();
    }

    private handleArrowKeys() {
      const runtimeGame = this.editor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();

      let directionX = this.oldDirectionX;
      let directionY = this.oldDirectionY;
      if (inputManager.isKeyPressed(LEFT_KEY) && !this.wasLeftKeyPressed) {
        directionX = -1;
      }
      if (inputManager.isKeyPressed(RIGHT_KEY) && !this.wasRightKeyPressed) {
        directionX = 1;
      }
      if (
        (!inputManager.isKeyPressed(LEFT_KEY) && this.oldDirectionX === -1) ||
        (!inputManager.isKeyPressed(RIGHT_KEY) && this.oldDirectionX === 1)
      ) {
        directionX = 0;
      }
      if (inputManager.isKeyPressed(UP_KEY) && !this.wasUpKeyPressed) {
        directionY = -1;
      }
      if (inputManager.isKeyPressed(DOWN_KEY) && !this.wasDownKeyPressed) {
        directionY = 1;
      }
      if (
        (!inputManager.isKeyPressed(UP_KEY) && this.oldDirectionY === -1) ||
        (!inputManager.isKeyPressed(DOWN_KEY) && this.oldDirectionY === 1)
      ) {
        directionY = 0;
      }
      const isMoving = directionX || directionY;
      const wasMoving = this.oldDirectionX || this.oldDirectionY;
      if (isMoving && !wasMoving) {
        this._objectMover.startMove();
        this.translationX = 0;
        this.translationY = 0;
        this.movingFrames = 0;
      }
      if (isMoving) {
        // Allow to move step by step
        if (this.movingFrames === 0 || this.movingFrames > 12) {
          const speed = isShiftPressed(inputManager) ? 5 : 1;
          this.translationX += directionX * speed;
          this.translationY += directionY * speed;
          this._objectMover.translate(
            this.editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
            this.translationX,
            this.translationY
          );
        }
        this.movingFrames++;
      }
      if (!isMoving && wasMoving) {
        const changeHappened = this._objectMover.endMove();
        this.editor._sendSelectionUpdate({
          hasSelectedObjectBeenModified: changeHappened,
        });
        this.translationX = 0;
        this.translationY = 0;
        this.movingFrames = 0;
      }
      this.wasLeftKeyPressed = inputManager.isKeyPressed(LEFT_KEY);
      this.wasRightKeyPressed = inputManager.isKeyPressed(RIGHT_KEY);
      this.wasUpKeyPressed = inputManager.isKeyPressed(UP_KEY);
      this.wasDownKeyPressed = inputManager.isKeyPressed(DOWN_KEY);
      this.oldDirectionX = directionX;
      this.oldDirectionY = directionY;
    }

    updateGrid(): void {
      const currentScene = this.editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      const topVisibleLayer = this.editor.getTopVisibleLayer();
      if (!topVisibleLayer) {
        return;
      }
      const runtimeLayerRender = topVisibleLayer
        ? topVisibleLayer.getRenderer()
        : null;
      const threeScene = runtimeLayerRender
        ? runtimeLayerRender.getThreeScene()
        : null;
      if (!threeScene) {
        return;
      }

      const editorGrid = this.editor.getEditorGrid();
      editorGrid.setNormal('Z');
      const game = this.editor.getRuntimeGame();
      const cameraCenter = this.editor.getCameraCenterFor2D();
      if (cameraCenter) {
        editorGrid.setPosition(cameraCenter[0], cameraCenter[1], 0);
      }
      editorGrid.setTreeScene(threeScene);
      editorGrid.setVisible(true);
      const zoomFactor = this.editor.getZoomFactor();
      editorGrid.setDivisionsCount(
        Math.floor(
          Math.max(
            game.getGameResolutionWidth() / (editorGrid.gridWidth * zoomFactor),
            game.getGameResolutionHeight() /
              (editorGrid.gridHeight * zoomFactor)
          )
        ) + 1
      );
    }

    remove(): void {
      if (!this._isShown) {
        return;
      }
      this.selectionHandle.removeFromParent();
      this._isShown = false;
    }

    isShown(): boolean {
      return this._isShown;
    }

    hasActuallyMoved(): boolean {
      return this.selectionHandle.hasActuallyMoved();
    }
  }

  const selectionStyleForMouse = {
    bigButtonSize: 10,
    smallButtonSize: 8,
    buttonPadding: 5,
    hitAreaPadding: 5,
  };

  const selectionStyleForTouch = {
    bigButtonSize: 14,
    smallButtonSize: 12,
    buttonPadding: 5,
    hitAreaPadding: 12,
  };

  enum ButtonLocation {
    Right = 1,
    Bottom = 2,
    Top = 4,
    Left = 8,
    TopLeft = Top | Left,
    TopRight = Top | Right,
    BottomRight = Bottom | Right,
    BottomLeft = Bottom | Left,
    Rotation = 16,
  }

  const buttonLocations = [
    ButtonLocation.Right,
    ButtonLocation.Bottom,
    ButtonLocation.Top,
    ButtonLocation.Left,
    ButtonLocation.TopLeft,
    ButtonLocation.TopRight,
    ButtonLocation.BottomRight,
    ButtonLocation.BottomLeft,
  ];

  const areAnyInstancesNotStraight = (objects: gdjs.RuntimeObject[]) => {
    for (const object of objects) {
      if (object.getAngle() % 90 !== 0) {
        return true;
      }
    }
    return false;
  };

  class SelectionHandle2D extends THREE.Object3D {
    buttons: Array<gdjs.InGameEditor.ThreeSquare> = [];
    rotationButton: ThreeCircle;

    state: 'idle' | 'resizing' | 'panning' | 'rotating' = 'idle';
    draggedButtonLocation: ButtonLocation | null = null;
    initialSelectionAABB: AABB3D = { min: [0, 0, 0], max: [0, 0, 0] };
    initialCursorPosition: FloatPoint = [0, 0];

    private _hasActuallyMoved = false;
    private _objectMover: ObjectMover2D;
    canDuplicatSelection = true;
    isHovered = false;

    constructor(objectMover: ObjectMover2D) {
      super();
      this._objectMover = objectMover;

      for (const buttonLocation of buttonLocations) {
        const button = new gdjs.InGameEditor.ThreeSquare(
          0xffffff,
          1,
          0x6868e8,
          1
        );
        this.buttons[buttonLocation] = button;
        this.add(button);
      }
      this.rotationButton = new ThreeCircle(0xffffff, 1, 0x6868e8, 1);
      this.add(this.rotationButton);
    }

    private update(
      aabb: AABB3D,
      threeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
      canvasHeight: float
    ) {
      const selectionStyle = checkHasTouchScreen()
        ? selectionStyleForTouch
        : selectionStyleForMouse;

      let minX = aabb.min[0];
      let minY = aabb.min[1];
      let maxX = aabb.max[0];
      let maxY = aabb.max[1];
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;

      this.buttons[ButtonLocation.TopLeft].position.x = minX;
      this.buttons[ButtonLocation.TopLeft].position.y = minY;
      this.buttons[ButtonLocation.TopRight].position.x = maxX;
      this.buttons[ButtonLocation.TopRight].position.y = minY;
      this.buttons[ButtonLocation.BottomRight].position.x = maxX;
      this.buttons[ButtonLocation.BottomRight].position.y = maxY;
      this.buttons[ButtonLocation.BottomLeft].position.x = minX;
      this.buttons[ButtonLocation.BottomLeft].position.y = maxY;

      this.buttons[ButtonLocation.Top].position.x = centerX;
      this.buttons[ButtonLocation.Top].position.y = minY;
      this.buttons[ButtonLocation.Right].position.x = maxX;
      this.buttons[ButtonLocation.Right].position.y = centerY;
      this.buttons[ButtonLocation.Bottom].position.x = centerX;
      this.buttons[ButtonLocation.Bottom].position.y = maxY;
      this.buttons[ButtonLocation.Left].position.x = minX;
      this.buttons[ButtonLocation.Left].position.y = centerY;

      this.rotationButton.position.x = centerX;
      this.rotationButton.position.y = minY;

      let cameraFactor: float;
      const cameraForward = new THREE.Vector3(0, 0, -1);
      const cameraToObject = new THREE.Vector3();
      if (threeCamera instanceof THREE.PerspectiveCamera) {
        cameraForward.applyQuaternion(threeCamera.quaternion);
        cameraFactor =
          (196 * Math.tan((threeCamera.fov * Math.PI) / 360)) /
          (threeCamera.zoom * canvasHeight);
      } else {
        cameraFactor =
          (threeCamera.top - threeCamera.bottom) / threeCamera.zoom;
      }
      for (const buttonLocation of buttonLocations) {
        const button = this.buttons[buttonLocation];

        let factor = cameraFactor;
        if (threeCamera instanceof THREE.PerspectiveCamera) {
          button.getWorldPosition(cameraToObject).sub(threeCamera.position);
          factor = cameraFactor * cameraToObject.dot(cameraForward);
        }

        button.rotation.order = threeCamera.rotation.order;
        button.rotation.x = -threeCamera.rotation.x;
        button.rotation.y = threeCamera.rotation.y;
        button.rotation.z = -threeCamera.rotation.z;

        const isCorner =
          (buttonLocation & (ButtonLocation.Left | ButtonLocation.Right)) > 0 &&
          (buttonLocation & (ButtonLocation.Top | ButtonLocation.Bottom)) > 0;
        const size = isCorner
          ? selectionStyle.bigButtonSize
          : selectionStyle.smallButtonSize;
        const scale = size * factor;
        button.scale.set(scale, scale, 1);

        const unitX =
          buttonLocation & ButtonLocation.Left
            ? -1
            : buttonLocation & ButtonLocation.Right
              ? 1
              : 0;
        const unitY =
          buttonLocation & ButtonLocation.Top
            ? -1
            : buttonLocation & ButtonLocation.Bottom
              ? 1
              : 0;
        const margin = selectionStyle.buttonPadding;
        button.position.x += unitX * (size / 2 + margin) * factor;
        button.position.y += unitY * (size / 2 + margin) * factor;
      }
      {
        const button = this.rotationButton;

        let factor = cameraFactor;
        if (threeCamera instanceof THREE.PerspectiveCamera) {
          button.getWorldPosition(cameraToObject).sub(threeCamera.position);
          factor = cameraFactor * cameraToObject.dot(cameraForward);
        }

        button.rotation.order = threeCamera.rotation.order;
        button.rotation.x = -threeCamera.rotation.x;
        button.rotation.y = threeCamera.rotation.y;
        button.rotation.z = -threeCamera.rotation.z;

        const size = selectionStyle.smallButtonSize;
        const scale = size * factor;
        button.scale.set(scale, scale, 1);

        const unitX = 0;
        const unitY = -1;
        const margin = selectionStyle.smallButtonSize * 4;
        button.position.x += unitX * (size / 2 + margin) * factor;
        button.position.y += unitY * (size / 2 + margin) * factor;
      }
    }

    step(editor: InGameEditor) {
      const currentScene = editor.getCurrentScene();
      if (!currentScene) {
        return;
      }
      const topVisibleLayer = editor.getTopVisibleLayer();
      if (!topVisibleLayer) {
        return;
      }
      const runtimeLayerRender = topVisibleLayer.getRenderer();
      const threeCamera = runtimeLayerRender.getThreeCamera();
      const threeScene = runtimeLayerRender.getThreeScene();
      if (!threeCamera || !threeScene) {
        return;
      }
      {
        const selectionAABB = editor.getSelectionAABB();
        if (selectionAABB) {
          this.update(
            selectionAABB,
            threeCamera,
            editor.getRuntimeGame().getGameResolutionHeight()
          );
        }
      }

      const inputManager = editor.getRuntimeGame().getInputManager();
      const isLeftButtonPressed = inputManager.isMouseButtonPressed(0);

      let hoverredButtonLocation: ButtonLocation | null = null;
      let isRotationButtonHovered = false;
      let isAreaHovered = false;
      if (this.state === 'idle') {
        if (editor.getSelectedObjects().length > 0) {
          const buttonLocation = this._getButtonUnderCursor(editor);
          if (buttonLocation === ButtonLocation.Rotation) {
            isRotationButtonHovered = true;
            editor.setCursorIcon(
              `url("${getSvgIconUrl(editor.getRuntimeGame(), 'InGameEditor-rotate24_black')}"),auto`
            );
          } else if (buttonLocation !== null) {
            hoverredButtonLocation = buttonLocation;
            const isVertical =
              (buttonLocation &
                (ButtonLocation.Left | ButtonLocation.Right)) ===
              0;
            const isHorizontal =
              (buttonLocation &
                (ButtonLocation.Top | ButtonLocation.Bottom)) ===
              0;
            editor.setCursorIcon(
              isVertical
                ? 'ns-resize'
                : isHorizontal
                  ? 'ew-resize'
                  : !!(buttonLocation & ButtonLocation.Top) ===
                      !!(buttonLocation & ButtonLocation.Left)
                    ? 'nwse-resize'
                    : 'nesw-resize'
            );
          }
        }
        if (!hoverredButtonLocation && !isRotationButtonHovered) {
          const objectUnderCursor = editor.getObjectUnderCursor();
          if (objectUnderCursor) {
            // Allow to grab objects that are not selected.
            if (
              editor._leftCursorButtonWatcher.isMouseButtonJustPressed() &&
              !editor.isLeftMouseButtonCaptured() &&
              !isShiftPressed(inputManager) &&
              !editor.getSelectedObjects().includes(objectUnderCursor)
            ) {
              editor._selection.clear();
              editor._selection.add(objectUnderCursor);
            }
            // An object left out of the selection (Shift is pressed) can't be used to drag it.
            isAreaHovered = editor
              .getSelectedObjects()
              .includes(objectUnderCursor);
          }
        }
      }
      this.isHovered = !!hoverredButtonLocation || isRotationButtonHovered;
      const selectedObjects = editor.getSelectedObjects();
      if (selectedObjects.length === 0) {
        return;
      }

      if (!isLeftButtonPressed || editor.isLeftMouseButtonCaptured()) {
        if (this.state === 'idle') {
          return;
        }
        const changeHappened = this._objectMover.endMove();
        editor._sendSelectionUpdate({
          hasSelectedObjectBeenModified: changeHappened,
        });

        this.state = 'idle';
        this.draggedButtonLocation = null;
        this._hasActuallyMoved = false;
        return;
      }

      if (
        editor._leftCursorButtonWatcher.isMouseButtonJustPressed() &&
        !editor.isLeftMouseButtonCaptured()
      ) {
        this.state = 'idle';
        this.draggedButtonLocation = null;
        this._hasActuallyMoved = false;
        const selectionAABB = editor.getSelectionAABB();
        if (!selectionAABB) {
          return;
        }
        if (hoverredButtonLocation) {
          this.state = 'resizing';
          this.draggedButtonLocation = hoverredButtonLocation;
        } else if (isRotationButtonHovered) {
          this.state = 'rotating';
        } else if (isAreaHovered) {
          this.state = 'panning';
          this.canDuplicatSelection = true;
        }
        if (this.state !== 'idle') {
          this.initialCursorPosition[0] = gdjs.evtTools.input.getCursorX(
            currentScene,
            '',
            0
          );
          this.initialCursorPosition[1] = gdjs.evtTools.input.getCursorY(
            currentScene,
            '',
            0
          );
          this.initialSelectionAABB.min[0] = selectionAABB.min[0];
          this.initialSelectionAABB.min[1] = selectionAABB.min[1];
          this.initialSelectionAABB.max[0] = selectionAABB.max[0];
          this.initialSelectionAABB.max[1] = selectionAABB.max[1];
          this._objectMover.startMove();
        }
      }

      if (this.state === 'idle') {
        return;
      }
      editor.captureLeftMouseButton();
      // A second finger moves the view: the selection keeps what was done
      // before, instead of following the cursor, which jumps to that finger.
      if (!editor.isCapturedLeftMouseButtonPressed()) {
        return;
      }
      const editorGrid = editor.getEditorGrid();
      if (this.state === 'panning') {
        // Only duplicate once the cursor has moved, to avoid silently
        // stacking a copy on the original with a Ctrl+click.
        if (
          this.canDuplicatSelection &&
          !editor._leftCursorButtonWatcher.hasCursorStayedStillWhilePressed({
            toleranceRadius: 3,
          })
        ) {
          if (isControlOrCmdPressed(inputManager)) {
            editor._duplicateSelectedObjects();
          }
          // Don't duplicate the object if it has already started to move or
          // has already been duplicated.
          this.canDuplicatSelection = false;
        }

        const cursorX = gdjs.evtTools.input.getCursorX(currentScene, '', 0);
        const cursorY = gdjs.evtTools.input.getCursorY(currentScene, '', 0);
        const initialCursorX = this.initialCursorPosition[0];
        const initialCursorY = this.initialCursorPosition[1];

        let translationX = cursorX - initialCursorX;
        let translationY = cursorY - initialCursorY;

        this._hasActuallyMoved =
          this._hasActuallyMoved || translationX !== 0 || translationY !== 0;

        if (this._hasActuallyMoved) {
          if (editorGrid.isSnappingEnabled(inputManager)) {
            const initialSelectionLeft = this.initialSelectionAABB.min[0];
            const initialSelectionRight = this.initialSelectionAABB.max[0];
            const initialSelectionTop = this.initialSelectionAABB.min[1];
            const initialSelectionBottom = this.initialSelectionAABB.max[1];
            const initialSelectionCenterX =
              (initialSelectionLeft + initialSelectionRight) / 2;
            const initialSelectionCenterY =
              (initialSelectionTop + initialSelectionBottom) / 2;
            const magnetLeft = initialCursorX < initialSelectionCenterX;
            const magnetTop = initialCursorY < initialSelectionCenterY;

            const initialMagnetX = magnetLeft
              ? initialSelectionLeft
              : initialSelectionRight;
            const initialMagnetY = magnetTop
              ? initialSelectionTop
              : initialSelectionBottom;
            const magnetPosition: FloatPoint = [0, 0];
            magnetPosition[0] = initialMagnetX + translationX;
            magnetPosition[1] = initialMagnetY + translationY;
            editorGrid.roundPositionToGrid(
              magnetPosition,
              !editorGrid.isSnappingEnabled(inputManager)
            );
            translationX = magnetPosition[0] - initialMagnetX;
            translationY = magnetPosition[1] - initialMagnetY;
          }

          this._objectMover.translate(
            editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
            translationX,
            translationY
          );
        }
      } else if (this.state === 'resizing') {
        if (!this.draggedButtonLocation) {
          return;
        }
        const oldAABB = this.initialSelectionAABB;
        const newAABB: AABB3D = { min: [0, 0, 0], max: [0, 0, 0] };
        newAABB.min[0] = oldAABB.min[0];
        newAABB.min[1] = oldAABB.min[1];
        newAABB.max[0] = oldAABB.max[0];
        newAABB.max[1] = oldAABB.max[1];
        let totalDeltaX = 0;
        let totalDeltaY = 0;
        const cursorX = gdjs.evtTools.input.getCursorX(currentScene, '', 0);
        const cursorY = gdjs.evtTools.input.getCursorY(currentScene, '', 0);
        if (this.draggedButtonLocation & ButtonLocation.Left) {
          totalDeltaX = cursorX - this.initialCursorPosition[0];
          newAABB.min[0] = oldAABB.min[0] + totalDeltaX;
        } else if (this.draggedButtonLocation & ButtonLocation.Right) {
          totalDeltaX = cursorX - this.initialCursorPosition[0];
          newAABB.max[0] = oldAABB.max[0] + totalDeltaX;
        }
        if (this.draggedButtonLocation & ButtonLocation.Top) {
          totalDeltaY = cursorY - this.initialCursorPosition[1];
          newAABB.min[1] = oldAABB.min[1] + totalDeltaY;
        } else if (this.draggedButtonLocation & ButtonLocation.Bottom) {
          totalDeltaY = cursorY - this.initialCursorPosition[1];
          newAABB.max[1] = oldAABB.max[1] + totalDeltaY;
        }

        const grabbingRelativeX =
          this.draggedButtonLocation & ButtonLocation.Left
            ? 0
            : this.draggedButtonLocation & ButtonLocation.Right
              ? 1
              : 0.5;
        const grabbingRelativeY =
          this.draggedButtonLocation & ButtonLocation.Top
            ? 0
            : this.draggedButtonLocation & ButtonLocation.Bottom
              ? 1
              : 0.5;

        const initialSelectionAABB = this.initialSelectionAABB;
        const initialSelectionWidth =
          initialSelectionAABB.max[0] - initialSelectionAABB.min[0];
        const initialSelectionHeight =
          initialSelectionAABB.max[1] - initialSelectionAABB.min[1];
        const initialSelectionDepth =
          initialSelectionAABB.max[2] - initialSelectionAABB.min[2];

        // Round the grabbed handle position on the grid.
        const initialGrabbingX =
          initialSelectionAABB.min[0] +
          initialSelectionWidth * grabbingRelativeX;
        const initialGrabbingY =
          initialSelectionAABB.min[1] +
          initialSelectionHeight * grabbingRelativeY;
        let grabbingPositionX = initialGrabbingX + totalDeltaX;
        let grabbingPositionY = initialGrabbingY + totalDeltaY;

        if (editorGrid.isSnappingEnabled(inputManager)) {
          const grabbingPosition: FloatPoint = [
            grabbingPositionX,
            grabbingPositionY,
          ];
          editorGrid.roundPositionForResizing(grabbingPosition);
          grabbingPositionX = grabbingPosition[0];
          grabbingPositionY = grabbingPosition[1];
        } else {
          // Without a grid, the position is still rounded to the nearest pixel.
          grabbingPositionX = Math.round(grabbingPositionX);
          grabbingPositionY = Math.round(grabbingPositionY);
        }
        let roundedTotalDeltaX = grabbingPositionX - initialGrabbingX;
        let roundedTotalDeltaY = grabbingPositionY - initialGrabbingY;

        const canMoveOnX =
          (this.draggedButtonLocation &
            (ButtonLocation.Left | ButtonLocation.Right)) !==
          0;
        const canMoveOnY =
          (this.draggedButtonLocation &
            (ButtonLocation.Top | ButtonLocation.Bottom)) !==
          0;
        if (!canMoveOnX) {
          roundedTotalDeltaX = 0;
        }
        if (!canMoveOnY) {
          roundedTotalDeltaY = 0;
        }

        const isLeft = this.draggedButtonLocation & ButtonLocation.Left;
        const isTop = this.draggedButtonLocation & ButtonLocation.Top;

        // Flip the deltas to end up in the nominal case of a bottom-right grabbed node.
        // Because a negative deltaX on the left grabbing handle will make the width greater
        // as a positive deltaX on the right grabbing handle would do.
        const flippedTotalDeltaX = isLeft
          ? -roundedTotalDeltaX
          : roundedTotalDeltaX;
        const flippedTotalDeltaY = isTop
          ? -roundedTotalDeltaY
          : roundedTotalDeltaY;

        let scaleX =
          initialSelectionWidth !== 0
            ? (initialSelectionWidth + flippedTotalDeltaX) /
              initialSelectionWidth
            : flippedTotalDeltaX;
        let scaleY =
          initialSelectionHeight !== 0
            ? (initialSelectionHeight + flippedTotalDeltaY) /
              initialSelectionHeight
            : flippedTotalDeltaY;
        let scaleZ = 1;

        const hasRotatedInstance = areAnyInstancesNotStraight(
          editor.getSelectedObjects() as Array<gdjs.RuntimeObject>
        );
        const proportional = isShiftPressed(inputManager);

        // Applying a rotation then a scaling can result to
        // an affine transformation with a shear transformation - which we don't want.
        // If any instance is rotated, we keep the aspect ratio (i.e: force proportional resizing)
        // to ensure a transformation without any shear.
        if (proportional || hasRotatedInstance) {
          // Choose the axis where the selection is the biggest.
          // That way the cursor is always on one edge.
          if (
            !canMoveOnY ||
            (canMoveOnX &&
              flippedTotalDeltaX * initialSelectionHeight >
                flippedTotalDeltaY * initialSelectionWidth)
          ) {
            scaleY = scaleX;
            scaleZ = scaleX;
          } else {
            scaleX = scaleY;
            scaleZ = scaleY;
          }
        }

        // No negative scale because instances can't be mirrored.
        // Make the minimal selection size to 1 to avoid absorption.
        // If size is already 0, use a minimum scale to avoid negative scales.
        scaleX = Math.max(
          initialSelectionWidth !== 0 ? 1 / initialSelectionWidth : 0.00001,
          scaleX
        );
        scaleY = Math.max(
          initialSelectionHeight !== 0 ? 1 / initialSelectionHeight : 0.00001,
          scaleY
        );
        scaleZ = Math.max(
          initialSelectionDepth !== 0 ? 1 / initialSelectionDepth : 0.00001,
          scaleZ
        );

        const fixedPointX =
          initialSelectionAABB.max[0] -
          grabbingRelativeX * initialSelectionWidth;
        const fixedPointY =
          initialSelectionAABB.max[1] -
          grabbingRelativeY * initialSelectionHeight;

        this._hasActuallyMoved =
          this._hasActuallyMoved || scaleX !== 1 || scaleY !== 1;
        this._objectMover.resize(
          editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
          scaleX,
          scaleY,
          scaleZ,
          fixedPointX,
          fixedPointY
        );
      } else if (this.state === 'rotating') {
        const cursorX = gdjs.evtTools.input.getCursorX(currentScene, '', 0);
        const cursorY = gdjs.evtTools.input.getCursorY(currentScene, '', 0);

        const deltaX = cursorX - this.initialCursorPosition[0];
        const initialSelectionHeight =
          this.initialSelectionAABB.max[1] - this.initialSelectionAABB.min[1];
        const initialSelectionCenterX =
          (this.initialSelectionAABB.min[0] +
            this.initialSelectionAABB.max[0]) /
          2;
        const initialSelectionCenterY =
          (this.initialSelectionAABB.min[1] +
            this.initialSelectionAABB.max[1]) /
          2;
        // Because the button is on top, consider the initial rotation vector to
        // be directed to the top.
        const deltaY =
          cursorY - this.initialCursorPosition[1] - initialSelectionHeight / 2;

        // The grabbable handle for rotation is on top.
        // Initially, totalDelta = (0 , selectionAABB.height() / 2)
        // (see the affectation of totalDeltaY in the rotateBy method).
        // So the initial angle given by atan2 is -90.
        // 90 is added to start with a angle delta of 0.
        const angle = (Math.atan2(deltaY, deltaX) * 180) / Math.PI + 90;

        this._hasActuallyMoved = this._hasActuallyMoved || angle !== 0;
        this._objectMover.rotate(
          editor.getSelectedObjects() as Array<gdjs.RuntimeObject>,
          angle,
          initialSelectionCenterX,
          initialSelectionCenterY
        );
      }
      {
        const selectionAABB = editor.getSelectionAABB();
        if (!selectionAABB) {
          return;
        }
        this.update(
          selectionAABB,
          threeCamera,
          editor.getRuntimeGame().getGameResolutionHeight()
        );
      }
    }

    private _getButtonUnderCursor(
      editor: gdjs.InGameEditor
    ): ButtonLocation | null {
      const intersects = editor._raycastFromCursorOnTopLayer(this.children);
      for (const intersect of intersects) {
        for (const buttonLocation of buttonLocations) {
          const button = this.buttons[buttonLocation];

          if (intersect.object.parent === button) {
            return buttonLocation;
          }
        }
        if (intersect.object.parent === this.rotationButton) {
          return ButtonLocation.Rotation;
        }
      }
      return null;
    }

    hasActuallyMoved(): boolean {
      return this._hasActuallyMoved;
    }
  }

  export namespace InGameEditor {
    /**
     * Shown by the editor instead of the game loading screen, so that the last
     * rendered frame stays visible while assets are loaded.
     */
    export class LoadingIndicator implements gdjs.LoadingScreen {
      private _element: HTMLDivElement | null = null;
      private _arc: SVGCircleElement | null = null;

      constructor(runtimeGameRenderer: gdjs.RuntimeGameRenderer) {
        const parent = runtimeGameRenderer.getDomElementContainer();
        if (!parent) return;
        const element = document.createElement('div');
        element.className = 'InGameEditor-LoadingIndicator';
        element.style.cssText = [
          'position: fixed',
          'top: calc(var(--in-game-editor-visible-area-top, 0%) + 15px)',
          'right: calc(var(--in-game-editor-visible-area-right, 0%) + 15px)',
          'width: 32px',
          'height: 32px',
          'pointer-events: none',
        ].join(';');
        element.innerHTML = `<svg viewBox="0 0 32 32" width="32" height="32">
          <circle cx="16" cy="16" r="16" fill="rgba(0, 0, 0, 0.5)" />
          <circle cx="16" cy="16" r="10" fill="none" stroke="rgba(255, 255, 255, 0.25)" stroke-width="3" />
          <circle cx="16" cy="16" r="10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" pathLength="100" />
        </svg>`;
        this._arc = element.querySelectorAll('circle')[2];
        this.setPercent(0);
        // Quick loadings show nothing.
        element.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 200,
          delay: 300,
          fill: 'both',
        });
        // The arc turns to show that loading goes on, even on a big file.
        element
          .querySelector('svg')!
          .animate(
            [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
            { duration: 1000, iterations: Infinity }
          );
        parent.appendChild(element);
        this._element = element;
      }

      setPercent(percent: float): void {
        if (!this._arc) return;
        // The arc is never empty, to stay visible at 0%.
        const length = 10 + 0.9 * percent;
        this._arc.setAttribute('stroke-dasharray', `${length} 100`);
      }

      renderIfNeeded(): boolean {
        // Nothing is rendered in the game canvas.
        return false;
      }

      unload(): Promise<void> {
        if (this._element) this._element.remove();
        this._element = null;
        return Promise.resolve();
      }
    }

    export class ThreeSquare extends THREE.Object3D {
      private contourLine: THREE.LineSegments<
        THREE.BufferGeometry,
        THREE.LineBasicMaterial
      > | null = null;
      private fillMesh: THREE.Mesh<
        THREE.PlaneGeometry,
        THREE.MeshBasicMaterial,
        THREE.Object3DEventMap
      > | null = null;

      constructor(
        fillColor: THREE.ColorRepresentation | null,
        fillOpacity: number,
        strokeColor: THREE.ColorRepresentation | null,
        strokeOpacity: number
      ) {
        super();

        if (fillColor) {
          this.fillMesh = this.getOrCreateFillMesh(fillColor, fillOpacity);
        }
        if (strokeColor) {
          this.contourLine = this.getOrCreateCountourLine(
            strokeColor,
            strokeOpacity
          );
        }
      }

      private getOrCreateFillMesh(
        fillColor: THREE.ColorRepresentation | null = null,
        fillOpacity: float = 0
      ): THREE.Mesh<
        THREE.PlaneGeometry,
        THREE.MeshBasicMaterial,
        THREE.Object3DEventMap
      > {
        if (this.fillMesh) {
          return this.fillMesh;
        }
        const fillMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(),
          new THREE.MeshBasicMaterial({
            color: fillColor || new THREE.Color(1, 1, 1),
            opacity: fillOpacity,
            toneMapped: false,
            depthTest: false,
            transparent: true,
            // The fog effects of the layer must not tint the editor handles.
            fog: false,
          })
        );
        fillMesh.renderOrder = Number.MAX_SAFE_INTEGER;
        this.add(fillMesh);
        return fillMesh;
      }

      private getOrCreateCountourLine(
        strokeColor: THREE.ColorRepresentation | null = null,
        strokeOpacity: float = 0
      ): THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
        if (this.contourLine) {
          return this.contourLine;
        }
        const indices = new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0]);
        const positions = new Float32Array([
          -0.5,
          -0.5,
          0, //
          0.5,
          -0.5,
          0, //
          0.5,
          0.5,
          0, //
          -0.5,
          0.5,
          0, //
        ]);

        const geometry = new THREE.BufferGeometry();
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(positions, 3)
        );

        const contourLine = new THREE.LineSegments<
          THREE.BufferGeometry,
          THREE.LineBasicMaterial
        >(
          geometry,
          new THREE.LineBasicMaterial({
            color: strokeColor || new THREE.Color(1, 1, 1),
            opacity: strokeOpacity,
            toneMapped: false,
            depthTest: false,
            transparent: true,
            // The fog effects of the layer must not tint the editor handles.
            fog: false,
          })
        );

        contourLine.renderOrder = Number.MAX_SAFE_INTEGER;
        this.add(contourLine);
        return contourLine;
      }

      setStrokeColor(strokeColor: THREE.ColorRepresentation | null): void {
        if (!strokeColor) {
          if (this.contourLine) {
            this.contourLine.material.dispose();
            this.contourLine.removeFromParent();
            this.contourLine = null;
          }
          return;
        }
        const contourLine = this.getOrCreateCountourLine();
        contourLine.material.color = new THREE.Color(strokeColor);
        contourLine.material.needsUpdate = true;
      }

      setStrokeOpacity(strokeOpacity: float): void {
        const contourLine = this.getOrCreateCountourLine();
        contourLine.material.opacity = strokeOpacity;
        contourLine.material.needsUpdate = true;
      }

      setFillColor(fillColor: THREE.ColorRepresentation | null): void {
        if (!fillColor) {
          if (this.fillMesh) {
            this.fillMesh.material.dispose();
            this.fillMesh.removeFromParent();
            this.fillMesh = null;
          }
          return;
        }
        const fillMesh = this.getOrCreateFillMesh();
        fillMesh.material.color = new THREE.Color(fillColor);
        fillMesh.material.needsUpdate = true;
      }

      setFillOpacity(fillOpacity: float): void {
        const fillMesh = this.getOrCreateFillMesh();
        fillMesh.material.opacity = fillOpacity;
        fillMesh.material.needsUpdate = true;
      }
    }
  }

  class ThreeCircle extends THREE.Object3D {
    constructor(
      fillColor: THREE.ColorRepresentation | null,
      fillOpacity: number,
      strokeColor: THREE.ColorRepresentation | null,
      strokeOpacity: number
    ) {
      super();

      const segmentCount = 16;
      if (fillColor) {
        const fillMesh = new THREE.Mesh(
          new THREE.CircleGeometry(0.5, segmentCount),
          new THREE.MeshBasicMaterial({
            color: fillColor,
            opacity: fillOpacity,
            toneMapped: false,
            depthTest: false,
            transparent: true,
            // The fog effects of the layer must not tint the editor handles.
            fog: false,
          })
        );
        fillMesh.renderOrder = Number.MAX_SAFE_INTEGER;
        this.add(fillMesh);
      }
      if (strokeColor) {
        const indices = new Uint16Array(segmentCount * 2);
        const positions = new Float32Array(segmentCount * 3);

        indices[0] = 0;
        for (let index = 1; index < segmentCount; index++) {
          // Previous segment end
          indices[index * 2 - 1] = index;
          // Current segment start
          indices[index * 2] = index;
        }
        indices[indices.length - 1] = 0;

        for (let index = 0; index < segmentCount; index++) {
          const angle = (2 * Math.PI * index) / segmentCount;
          positions[index * 3] = 0.5 * Math.cos(angle);
          positions[index * 3 + 1] = 0.5 * Math.sin(angle);
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(positions, 3)
        );

        const contourLine = new THREE.LineSegments<
          THREE.BufferGeometry,
          THREE.LineBasicMaterial
        >(
          geometry,
          new THREE.LineBasicMaterial({
            color: strokeColor,
            opacity: strokeOpacity,
            toneMapped: false,
            depthTest: false,
            transparent: true,
            // The fog effects of the layer must not tint the editor handles.
            fog: false,
          })
        );

        contourLine.renderOrder = Number.MAX_SAFE_INTEGER;
        this.add(contourLine);
      }
    }
  }

  /**
   * The data of an object of an unknown type can be anything: for instance,
   * the data of a custom object has no `content`. The placeholder only needs
   * the dimensions of `content`, which are optional.
   */
  const toUnknownObjectData = (
    objectData: gdjs.Object3DData
  ): gdjs.Object3DData =>
    objectData.content
      ? objectData
      : { ...objectData, content: {} as gdjs.Object3DData['content'] };

  /**
   * A 3D object placeholder that is used as a fall back when the object type
   * is not known.
   */
  class UnknownRuntimeObject extends gdjs.RuntimeObject3D {
    _renderer: UnknownRuntimeObjectRenderer;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      objectData: gdjs.Object3DData,
      instanceData?: InstanceData
    ) {
      super(instanceContainer, toUnknownObjectData(objectData), instanceData);
      this._renderer = new UnknownRuntimeObjectRenderer(
        this,
        instanceContainer
      );
    }

    override updateFromObjectData(
      oldObjectData: gdjs.Object3DData,
      newObjectData: gdjs.Object3DData
    ): boolean {
      return super.updateFromObjectData(
        toUnknownObjectData(oldObjectData),
        toUnknownObjectData(newObjectData)
      );
    }

    override getRenderer(): gdjs.RuntimeObject3DRenderer {
      return this._renderer;
    }

    override onDestroyed(): void {
      super.onDestroyed();
      this._renderer.onDestroyed();
    }
  }
  gdjs.registerObject(gdjs.inGameEditorUnknownObjectType, UnknownRuntimeObject);

  class UnknownRuntimeObjectRenderer extends gdjs.RuntimeObject3DRenderer {
    private _threeObject: THREE.Mesh;

    constructor(
      runtimeObject: UnknownRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(),
        runtimeObject
          .getInstanceContainer()
          .getGame()
          .getImageManager()
          .getThreeMaterial('', {
            useTransparentTexture: false,
            forceBasicMaterial: true,
            vertexColors: false,
          })
      );
      super(runtimeObject, instanceContainer, cube);
      this._threeObject = cube;
      this.updateSize();
      this.updatePosition();
      this.updateRotation();
    }

    onDestroyed(): void {
      this._threeObject.removeFromParent();
      this._threeObject.geometry.dispose();
    }
  }
}
