namespace gdjs {
  /**
   * NavMeshBridgeRuntimeBehavior marks an object as an end of a bridge: the
   * two ends with the same name make a bridge that characters cross in a
   * straight line (a jump over a gap, a ladder...), whatever is in between.
   *
   * Bridges are the "off-mesh connections" of Detour: the start is stored in
   * the tile of the navigation mesh containing it, and can only link to the
   * end if it is in the same tile or in a neighbor tile.
   * @category Behaviors > NavMesh pathfinding
   */
  export class NavMeshBridgeRuntimeBehavior extends gdjs.RuntimeBehavior {
    _bridgeName: string;
    _isStart: boolean;
    _isBidirectional: boolean;
    _jumpHeight: float;
    _radius: float;
    _manager: gdjs.NavMeshObstaclesManager;
    _registeredInManager: boolean = false;

    // The position of the object when it was given to the navigation mesh.
    _oldCenterX: float = 0;
    _oldCenterY: float = 0;
    _oldZ: float = 0;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, behaviorData, owner);
      this._bridgeName = behaviorData.bridgeName || '';
      this._isStart = behaviorData.end !== 'End';
      this._isBidirectional = behaviorData.bidirectional !== false;
      this._jumpHeight = behaviorData.jumpHeight || 0;
      this._radius = behaviorData.radius || 0;
      this._manager =
        gdjs.NavMeshObstaclesManager.getManager(instanceContainer);
    }

    override applyBehaviorOverriding(behaviorData): boolean {
      if (behaviorData.bridgeName !== undefined) {
        this._bridgeName = behaviorData.bridgeName;
      }
      if (behaviorData.end !== undefined) {
        this._isStart = behaviorData.end !== 'End';
      }
      if (behaviorData.bidirectional !== undefined) {
        this._isBidirectional = !!behaviorData.bidirectional;
      }
      if (behaviorData.jumpHeight !== undefined) {
        this._jumpHeight = behaviorData.jumpHeight;
      }
      if (behaviorData.radius !== undefined) {
        this._radius = behaviorData.radius;
      }
      if (this._registeredInManager) {
        this._manager.updateBridgeEnd(this);
      }
      return true;
    }

    override onDestroy() {
      if (this._registeredInManager) {
        this._manager.removeBridgeEnd(this);
        this._registeredInManager = false;
      }
    }

    override doStepPreEvents(instanceContainer: gdjs.RuntimeInstanceContainer) {
      if (!this.activated() && this._registeredInManager) {
        this._manager.removeBridgeEnd(this);
        this._registeredInManager = false;
      } else if (this.activated() && !this._registeredInManager) {
        this.addToManager();
      }
      if (!this._registeredInManager) {
        return;
      }
      if (this.hasMoved()) {
        this.rememberPosition();
        this._manager.updateBridgeEnd(this);
      }
    }

    override doStepPostEvents(
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {}

    override onActivate() {
      if (!this._registeredInManager) {
        this.addToManager();
      }
    }

    override onDeActivate() {
      if (this._registeredInManager) {
        this._manager.removeBridgeEnd(this);
        this._registeredInManager = false;
      }
    }

    private addToManager() {
      this.rememberPosition();
      this._manager.addBridgeEnd(this);
      this._registeredInManager = true;
    }

    private rememberPosition() {
      const owner = this.owner;
      this._oldCenterX = owner.getCenterXInScene();
      this._oldCenterY = owner.getCenterYInScene();
      this._oldZ = gdjs.Base3DHandler.is3D(owner) ? owner.getZ() : 0;
    }

    /**
     * Bridges are not voxelized like obstacles: the tile of a bridge is
     * built again as soon as an end moved by more than a pixel.
     */
    private hasMoved(): boolean {
      const owner = this.owner;
      const z = gdjs.Base3DHandler.is3D(owner) ? owner.getZ() : 0;
      return (
        Math.abs(owner.getCenterXInScene() - this._oldCenterX) > 1 ||
        Math.abs(owner.getCenterYInScene() - this._oldCenterY) > 1 ||
        Math.abs(z - this._oldZ) > 1
      );
    }

    /**
     * The name shared by the two ends of the bridge.
     */
    getBridgeName(): string {
      return this._bridgeName;
    }

    setBridgeName(bridgeName: string): void {
      if (this._bridgeName === bridgeName) {
        return;
      }
      this._bridgeName = bridgeName;
      if (this._registeredInManager) {
        this._manager.updateBridgeEnd(this);
      }
    }

    /**
     * True for the start of the bridge: the only end where one-way bridges
     * can be entered.
     */
    isStart(): boolean {
      return this._isStart;
    }

    isBidirectional(): boolean {
      return this._isBidirectional;
    }

    /**
     * The height of the jump above the highest end, in pixels.
     */
    getJumpHeight(): float {
      return this._jumpHeight;
    }

    setJumpHeight(jumpHeight: float): void {
      if (this._jumpHeight === jumpHeight) {
        return;
      }
      this._jumpHeight = jumpHeight;
      if (this._registeredInManager) {
        this._manager.updateBridgeEnd(this);
      }
    }

    /**
     * How far from the center of the object the floor is searched: half of
     * the biggest dimension of the object when left to 0.
     */
    getRadius(): float {
      return (
        this._radius ||
        Math.max(this.owner.getWidth(), this.owner.getHeight()) / 2
      );
    }
  }
  gdjs.registerBehavior(
    'NavMeshPathfinding::NavMeshBridgeBehavior',
    gdjs.NavMeshBridgeRuntimeBehavior
  );
}
