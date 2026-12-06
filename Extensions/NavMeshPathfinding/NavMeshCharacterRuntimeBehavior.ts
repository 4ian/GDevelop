namespace gdjs {
  const loadRecast = async () => {
    try {
      const module = await import('./recast-navigation.wasm.js');
      const initializeRecast = module.default;
      if (!initializeRecast) {
        throw new Error('No default export found in Recast.');
      }

      const recastModule =
        (await initializeRecast()) as typeof RecastNav.RawModule;
      // The tiles of navigation meshes are built with the low level functions
      // of the module (see `NavMeshTileBuilder`). RecastNav is given the same
      // module: otherwise, it would instantiate a second WebAssembly module,
      // the "compat" build embedded in `A_recast-navigation-generators.js`.
      // The vendored `init` expects a function returning the module, but the
      // typings of `@recast-navigation/core` declare the module itself.
      await RecastNav.init(
        (() => recastModule) as unknown as Parameters<typeof RecastNav.init>[0]
      );
      gdjs.NavMeshTileBuilder.recastModule = recastModule;
    } catch (err) {
      console.error('Unable to load Recast navigation mesh library.', err);
      throw err;
    }
  };
  gdjs.registerAsynchronouslyLoadingLibraryPromise(loadRecast());

  /** `DT_CROWDAGENT_STATE_OFFMESH` of Detour: the agent crosses a bridge. */
  const crowdAgentStateOffMesh = 2;

  interface NavMeshCharacterNetworkSyncDataType {
    // Syncing the path and its position on it should be enough to have a good prediction.
    d: RecastNav.Vector3;
    pf: boolean;
    as: number;
    re: boolean;
    ma: number;
  }

  /** @category Behaviors > NavMesh pathfinding */
  export interface NavMeshCharacterNetworkSyncData
    extends BehaviorNetworkSyncData {
    props: NavMeshCharacterNetworkSyncDataType;
  }

  /**
   * NavMeshCharacterRuntimeBehavior represents a behavior allowing objects to
   * follow a path computed to avoid obstacles.
   * @category Behaviors > NavMesh pathfinding
   */
  export class NavMeshCharacterRuntimeBehavior extends gdjs.RuntimeBehavior {
    _path: Array<RecastNav.Vector3> = [];

    // Behavior configuration:
    _angularMaxSpeed: float;
    _rotateObject: boolean;
    _angleOffset: float;
    _radius: float;
    _agent: RecastNav.CrowdAgent | null = null;
    _crowdAgentParams: Partial<RecastNav.CrowdAgentParams> = {
      radius: 40,
      height: 100,
      maxAcceleration: 1000,
      maxSpeed: 300,
      collisionQueryRange: 120,
      separationWeight: 1.0,
    };

    _oldX: float = 0;
    _oldY: float = 0;
    _oldZ: float = 0;

    // Attributes used for traveling on the path:
    _pathFound: boolean = false;
    _reachedEnd: boolean = false;
    _movementAngle: float = 0;

    _manager: NavMeshObstaclesManager;

    // The bridge being crossed (see `NavMeshBridgeRuntimeBehavior`):
    /** How the character crosses the bridge, or 'none' when it doesn't. */
    _bridgeCrossing: 'none' | 'crowd' | 'physics' = 'none';
    _bridge: gdjs.NavMeshBridge | null = null;
    // The end the character jumps from, and the one it jumps to, in the
    // coordinates of the scene.
    _bridgeFromX: float = 0;
    _bridgeFromY: float = 0;
    _bridgeFromZ: float = 0;
    _bridgeToX: float = 0;
    _bridgeToY: float = 0;
    _bridgeToZ: float = 0;
    _bridgeJumpHeight: float = 0;
    /** The physics character of the object: searched once (see `getPhysicsCharacter`). */
    _physicsCharacter:
      | gdjs.PhysicsCharacter3DRuntimeBehavior
      | null
      | undefined = undefined;
    // The jump done by a physics engine (see `startBridgeCrossing`).
    _bridgePhysicsCharacter: gdjs.PhysicsCharacter3DRuntimeBehavior | null =
      null;
    _bridgeCrossingTime: float = 0;
    _bridgeCrossingDuration: float = 0;
    _bridgeHorizontalSpeed: float = 0;
    _bridgeHasLeftFloor: boolean = false;
    _bridgeOldForwardDeceleration: float = 0;
    _bridgeOldSidewaysDeceleration: float = 0;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, behaviorData, owner);

      this._angularMaxSpeed = behaviorData.angularMaxSpeed;
      this._rotateObject = behaviorData.rotateObject;
      this._angleOffset = behaviorData.angleOffset;
      this._radius = behaviorData.radius;
      this._crowdAgentParams.maxAcceleration = behaviorData.acceleration;
      this._crowdAgentParams.maxSpeed = behaviorData.maxSpeed;
      this._crowdAgentParams.collisionQueryRange =
        behaviorData.avoidanceSightRange;

      this._manager =
        gdjs.NavMeshObstaclesManager.getManager(instanceContainer);
    }

    override onCreated(): void {
      this._manager.addCharacter(this);
    }

    override applyBehaviorOverriding(behaviorData): boolean {
      if (behaviorData.acceleration !== undefined) {
        this.setAcceleration(behaviorData.acceleration);
      }
      if (behaviorData.maxSpeed !== undefined) {
        this.setMaxSpeed(behaviorData.maxSpeed);
      }
      if (behaviorData.angularMaxSpeed !== undefined) {
        this.setAngularMaxSpeed(behaviorData.angularMaxSpeed);
      }
      if (behaviorData.rotateObject !== undefined) {
        this.setRotateObject(behaviorData.rotateObject);
      }
      if (behaviorData.angleOffset !== undefined) {
        this.setAngleOffset(behaviorData.angleOffset);
      }
      if (behaviorData.radius !== undefined) {
        this._radius = behaviorData.radius;
        this._manager.invalidateNavMesh();
      }
      if (behaviorData.avoidanceSightRange !== undefined) {
        this._crowdAgentParams.collisionQueryRange =
          behaviorData.avoidanceSightRange;
      }
      return true;
    }

    override getNetworkSyncData(
      options: GetNetworkSyncDataOptions
    ): NavMeshCharacterNetworkSyncData {
      return {
        ...super.getNetworkSyncData(options),
        props: {
          d: this._path[this._path.length - 1] || null,
          pf: this._pathFound,
          as: this._angularMaxSpeed,
          re: this._reachedEnd,
          ma: this._movementAngle,
        },
      };
    }

    override updateFromNetworkSyncData(
      networkSyncData: NavMeshCharacterNetworkSyncData,
      options: UpdateFromNetworkSyncDataOptions
    ): void {
      super.updateFromNetworkSyncData(networkSyncData, options);
      const behaviorSpecificProps = networkSyncData.props;
      if (behaviorSpecificProps.d !== undefined) {
        // TODO Try a more reliable synchronization by overriding the path using the low level API.
        const destination = this._path[this._path.length - 1];
        if (behaviorSpecificProps.d === null) {
          if (destination) {
            this.stop();
          }
        } else if (
          !destination ||
          destination.x !== behaviorSpecificProps.d.x ||
          destination.y !== behaviorSpecificProps.d.y ||
          destination.z !== behaviorSpecificProps.d.z
        ) {
          this.moveTo(
            behaviorSpecificProps.d.x,
            behaviorSpecificProps.d.y,
            behaviorSpecificProps.d.z
          );
        }
      }
      if (behaviorSpecificProps.pf !== undefined) {
        this._pathFound = behaviorSpecificProps.pf;
      }
      if (behaviorSpecificProps.as !== undefined) {
        this._angularMaxSpeed = behaviorSpecificProps.as;
      }
      if (behaviorSpecificProps.re !== undefined) {
        this._reachedEnd = behaviorSpecificProps.re;
      }
      if (behaviorSpecificProps.ma !== undefined) {
        this._movementAngle = behaviorSpecificProps.ma;
      }
    }

    override onActivate() {
      this._manager.addCharacter(this);
    }

    override onDeActivate() {
      this.cancelBridgeCrossing();
      this._manager.removeCharacter(this);
    }

    override onDestroy() {
      this.cancelBridgeCrossing();
      this._manager.removeCharacter(this);
    }

    stop(): void {
      this.cancelBridgeCrossing();
      if (!this._agent) {
        return;
      }
      this._path = [];
      this._pathFound = false;
      this._reachedEnd = false;
      this._agent.resetMoveTarget();
    }

    /**
     * Compute and move on the path to the specified destination.
     */
    moveTo(x: float, y: float, z: float): void {
      this._path = [];
      this._manager.rebuildNavMeshIfNeeded();
      this._manager.buildTilesAround(this.owner.getX(), this.owner.getY());
      this._manager.buildTilesAround(x, y);
      if (!this._manager.navMesh || !this._agent) {
        this._pathFound = false;
        return;
      }

      const origin = this._manager.findClosestPoint(
        this.owner.getX(),
        this.owner.getY(),
        gdjs.Base3DHandler.is3D(this.owner) ? this.owner.getZ() : 0
      );
      if (!origin) {
        this._pathFound = false;
        return;
      }
      const agentInitialPosition = this._agent.position();
      // Teleporting the agent resets its velocity and move target,
      // so it's only done (and rolled back) when actually needed.
      let hasTeleported = false;
      if (
        agentInitialPosition.x !== origin.x ||
        agentInitialPosition.y !== origin.y ||
        agentInitialPosition.z !== origin.z
      ) {
        this._agent.teleport(origin);
        hasTeleported = true;
      }

      const destination = this._manager.findClosestPoint(x, y, z);
      if (!destination) {
        this._pathFound = false;
        if (hasTeleported) {
          this._agent.teleport(agentInitialPosition);
        }
        return;
      }

      this._pathFound = this._agent.requestMoveTarget(destination);
      if (this._pathFound) {
        this._reachedEnd = false;
        this.setObjectPosition(
          origin.x,
          this._manager.is3D ? origin.z : origin.z * this._manager.speedScaleY,
          origin.y
        );
      } else if (hasTeleported) {
        this._agent.teleport(agentInitialPosition);
      }
    }

    /**
     * Move the object where the agent is, and remember it to detect when
     * something else moves the object.
     *
     * The height of the navigation mesh can be a bit above the floor: a 3D
     * physics character keeps its own height, as the physics engine keeps it
     * on the floor.
     */
    private setObjectPosition(x: float, y: float, z: float): void {
      const owner = this.owner;
      owner.setX(x);
      owner.setY(y);
      this._oldX = x;
      this._oldY = y;
      if (gdjs.Base3DHandler.is3D(owner)) {
        if (!this.getPhysicsCharacter()) {
          owner.setZ(z);
        }
        this._oldZ = owner.getZ();
      } else {
        this._oldZ = z;
      }
    }

    /**
     * The 3D physics character behavior of the object, if any: the physics
     * engine keeps the object on the floor and makes it jump over bridges,
     * the navigation mesh only moves it horizontally.
     */
    private getPhysicsCharacter(): gdjs.PhysicsCharacter3DRuntimeBehavior | null {
      if (this._physicsCharacter === undefined) {
        this._physicsCharacter = this.findPhysicsCharacter();
      }
      const physicsCharacter = this._physicsCharacter;
      return physicsCharacter &&
        physicsCharacter.activated() &&
        this._manager.is3D &&
        gdjs.Base3DHandler.is3D(this.owner)
        ? physicsCharacter
        : null;
    }

    private findPhysicsCharacter(): gdjs.PhysicsCharacter3DRuntimeBehavior | null {
      if (!gdjs.PhysicsCharacter3DRuntimeBehavior) {
        return null;
      }
      // @ts-ignore - access to `_behaviors` is needed to find the behavior whatever its name.
      for (const behavior of this.owner._behaviors) {
        if (behavior instanceof gdjs.PhysicsCharacter3DRuntimeBehavior) {
          return behavior;
        }
      }
      return null;
    }

    /**
     * Search the path to the destination again, for instance after the
     * navigation mesh changed.
     */
    refreshPath(): void {
      if (
        !this._agent ||
        !this._pathFound ||
        this._reachedEnd ||
        // The agent has no target while the character jumps: the path is
        // searched again when it lands.
        this._bridgeCrossing === 'physics'
      ) {
        return;
      }
      this._path = [];
      this._agent.requestMoveTarget(this._agent.target());
    }

    teleportAgentToObjectIfNeeded(): void {
      const physicsCharacter = this.getPhysicsCharacter();
      // Libraries used by other movement behaviors might have different float
      // precision (for instance Physics3DRuntimeBehavior).
      // We take a big error margin because the error is proportional to the
      // coordinate values, so it can grow quite a lot in huge maps and the old
      // agent position is still relevant if the object moved less than a pixel.
      if (
        Math.abs(this.owner.getX() - this._oldX) +
          Math.abs(this.owner.getY() - this._oldY) +
          // The physics engine moves the character up and down (for instance
          // when it lands): only horizontal moves count.
          (gdjs.Base3DHandler.is3D(this.owner) && !physicsCharacter
            ? Math.abs(this.owner.getZ() - this._oldZ)
            : 0) <
        0.1
      ) {
        return;
      }
      if (!this._agent) {
        // Try to create the agent at the new object position.
        this._manager.buildCharacterAgent(this);
        return;
      }
      const agent = this._agent;
      const newX = this.owner.getX();
      const newY = this.owner.getY();
      if (physicsCharacter && gdjs.Base3DHandler.is3D(this.owner)) {
        // The floor of the navigation mesh can be a bit above the actual
        // floor where the physics engine keeps the character: the agent is
        // put back on the navigation mesh.
        const point = this._manager.findClosestPoint(
          newX,
          newY,
          this.owner.getZ()
        );
        if (!point) {
          // The character is off the navigation mesh: the agent will follow
          // it as soon as it is back on it.
          return;
        }
        agent.teleport(point);
        this._oldX = newX;
        this._oldY = newY;
        this._oldZ = this.owner.getZ();
        this._path = [];
        this._pathFound = false;
        return;
      }
      // For 2D we keep the agent position for Z because the ground may not be
      // at 0 because of rasterization.
      const newZ = gdjs.Base3DHandler.is3D(this.owner)
        ? this.owner.getZ()
        : agent.raw.get_npos(1);

      agent.teleport({
        x: newX,
        y: newZ,
        z: this._manager.is3D ? newY : newY * this._manager.inverseSpeedScaleY,
      });
      this._oldX = newX;
      this._oldY = newY;
      this._oldZ = newZ;
      this._path = [];
      this._pathFound = false;
    }

    override doStepPreEvents(instanceContainer: gdjs.RuntimeInstanceContainer) {
      const timeDelta = this.owner.getElapsedTime() / 1000;
      // The wrapper interpolation seems bugged, so we don't use it.
      this._manager.step(timeDelta);

      const agent = this._agent;
      if (!agent) {
        return;
      }

      // Path found: memorize it
      // We can't get the agent path before a first step, so we do it here.
      if (this._path.length === 0 && agent.raw.ncorners > 0) {
        const path = agent.corners();
        path.push(agent.target());
        for (const point of path) {
          const y = point.y;
          point.y = point.z;
          point.z = y;
          if (!this._manager.is3D) {
            point.y *= this._manager.speedScaleY;
          }
        }
        this._path = path;
      }

      if (this._bridgeCrossing === 'physics') {
        this.stepPhysicsBridgeCrossing(timeDelta);
        return;
      }
      const isOnBridge = agent.state() === crowdAgentStateOffMesh;
      if (isOnBridge && this._bridgeCrossing === 'none') {
        if (this.startBridgeCrossing() === 'physics') {
          // The physics engine moves the object from now on.
          return;
        }
      } else if (!isOnBridge && this._bridgeCrossing === 'crowd') {
        this.endBridgeCrossing();
      }

      let newX = agent.raw.get_npos(0);
      let newY = this._manager.is3D
        ? agent.raw.get_npos(2)
        : agent.raw.get_npos(2) * this._manager.speedScaleY;
      let newZ = agent.raw.get_npos(1);
      if (this._bridgeCrossing === 'crowd') {
        newZ = this.getBridgeArcZ(newX, newY);
      }

      const destinationX = this.getDestinationX();
      const destinationY = this.getDestinationY();
      const destinationZ = this.getDestinationZ();

      const velocity = agent.desiredVelocity();
      let velocityX = velocity.x;
      let velocityY = velocity.z;
      if (this._bridgeCrossing === 'crowd') {
        // The crowd moves the agent along the bridge without a velocity.
        velocityX = this._bridgeToX - this._bridgeFromX;
        velocityY = this._bridgeToY - this._bridgeFromY;
      }
      if (Math.abs(velocityX) + Math.abs(velocityY) > 0) {
        // Avoid to rotate strangely at the end of the path
        if (
          Math.abs(destinationX - newX) > 3 ||
          Math.abs(destinationY - newY) > 3
        ) {
          this._movementAngle = gdjs.evtTools.common.mod(
            gdjs.toDegrees(Math.atan2(velocityY, velocityX)),
            360
          );
        }
        if (
          this._rotateObject &&
          this.owner.getAngle() !== this._movementAngle + this._angleOffset
        ) {
          this.owner.rotateTowardAngle(
            this._movementAngle + this._angleOffset,
            this._angularMaxSpeed
          );
        }
      }
      if (
        Math.abs(newX - destinationX) < 1 &&
        Math.abs(newY - destinationY) < 1 &&
        (!gdjs.Base3DHandler.is3D(this.owner) ||
          Math.abs(newZ - destinationZ) < 1)
      ) {
        this._reachedEnd = true;
        agent.resetMoveTarget();
      }
      this.setObjectPosition(newX, newY, newZ);
      if (gdjs.Base3DHandler.is3D(this.owner) && !this.getPhysicsCharacter()) {
        this.owner.setEstimatedVelocityX(agent.raw.get_vel(0));
        this.owner.setEstimatedVelocityY(agent.raw.get_vel(1));
        this.owner.setEstimatedVelocityZ(agent.raw.get_vel(2));
      }
    }

    override doStepPostEvents(
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      this._manager.hasStepped = false;
    }

    /**
     * The agent entered a bridge: find which one, and how the character
     * crosses it.
     *
     * The crowd moves the agent in a straight line from one end to the other,
     * and the character follows it with the height of a jump (see
     * `getBridgeArcZ`). But a character moved by a physics engine
     * (`PhysicsCharacter3DRuntimeBehavior`) really jumps: the agent waits for
     * it at the end of the bridge, and the path is searched again when the
     * character lands.
     *
     * @returns the way the bridge is crossed.
     */
    private startBridgeCrossing(): 'none' | 'crowd' | 'physics' {
      const agent = this._agent;
      if (!agent) {
        return 'none';
      }
      const { is3D } = this._manager;
      const toSceneY = (navMeshZ: float) =>
        is3D ? navMeshZ : navMeshZ * this._manager.speedScaleY;
      const agentX = agent.raw.get_npos(0);
      const agentZ = agent.raw.get_npos(2);

      // The bridge is the one with the closest end that can be entered.
      let bridge: gdjs.NavMeshBridge | null = null;
      let isEnteredFromStart = true;
      let distanceMin = Number.POSITIVE_INFINITY;
      for (const candidate of this._manager.getBridges().values()) {
        const { connection } = candidate;
        const startDistance = Math.hypot(
          connection.startX - agentX,
          connection.startZ - agentZ
        );
        if (startDistance < distanceMin) {
          distanceMin = startDistance;
          bridge = candidate;
          isEnteredFromStart = true;
        }
        if (connection.isBidirectional) {
          const endDistance = Math.hypot(
            connection.endX - agentX,
            connection.endZ - agentZ
          );
          if (endDistance < distanceMin) {
            distanceMin = endDistance;
            bridge = candidate;
            isEnteredFromStart = false;
          }
        }
      }
      this._bridge = bridge;
      this._bridgeCrossing = 'crowd';
      if (!bridge) {
        // The character stays at the height of the agent.
        this._bridgeJumpHeight = 0;
        this._bridgeFromX = this._bridgeToX = agentX;
        this._bridgeFromY = this._bridgeToY = toSceneY(agentZ);
        this._bridgeFromZ = this._bridgeToZ = agent.raw.get_npos(1);
        return 'crowd';
      }
      const { connection } = bridge;
      this._bridgeJumpHeight = bridge.jumpHeight;
      if (isEnteredFromStart) {
        this._bridgeFromX = connection.startX;
        this._bridgeFromY = toSceneY(connection.startZ);
        this._bridgeFromZ = connection.startY;
        this._bridgeToX = connection.endX;
        this._bridgeToY = toSceneY(connection.endZ);
        this._bridgeToZ = connection.endY;
      } else {
        this._bridgeFromX = connection.endX;
        this._bridgeFromY = toSceneY(connection.endZ);
        this._bridgeFromZ = connection.endY;
        this._bridgeToX = connection.startX;
        this._bridgeToY = toSceneY(connection.startZ);
        this._bridgeToZ = connection.startY;
      }

      const physicsCharacter = this.getPhysicsCharacter();
      if (!physicsCharacter || !gdjs.Base3DHandler.is3D(this.owner)) {
        return 'crowd';
      }
      // The agent waits at the end of the bridge, without a target.
      const bridgeEndOnNavMesh = this._manager.findClosestPoint(
        this._bridgeToX,
        this._bridgeToY,
        this._bridgeToZ
      );
      if (!bridgeEndOnNavMesh) {
        return 'crowd';
      }
      const gravity = physicsCharacter.getGravity();
      const owner = this.owner;
      const horizontalDistance = Math.hypot(
        this._bridgeToX - owner.getX(),
        this._bridgeToY - owner.getY()
      );
      const heightDifference = this._bridgeToZ - owner.getZ();
      // The jump reaches the height of the bridge above its highest end,
      // then falls down to the end.
      const apexHeight = Math.max(0, heightDifference) + bridge.jumpHeight;
      if (gravity <= 0 || apexHeight <= 0) {
        return 'crowd';
      }
      // The physics character decreases its jump speed and increases its
      // fall speed at the same time: it slows down twice as fast as the
      // gravity on its way up, and is back at its start height when its jump
      // speed reaches 0, falling as fast as it jumped.
      let jumpSpeed = 2 * Math.sqrt(gravity * apexHeight);
      const getDuration = (jumpSpeed: float): float =>
        heightDifference > 0
          ? // Landing on the way down, above the start height.
            (jumpSpeed +
              Math.sqrt(
                Math.max(
                  0,
                  jumpSpeed * jumpSpeed - 4 * gravity * heightDifference
                )
              )) /
            (2 * gravity)
          : // Falling further down from the start height.
            jumpSpeed / gravity +
            (Math.sqrt(jumpSpeed * jumpSpeed - 2 * gravity * heightDifference) -
              jumpSpeed) /
              gravity;
      let duration = getDuration(jumpSpeed);
      let horizontalSpeed = horizontalDistance / duration;
      const horizontalSpeedMax = physicsCharacter.getForwardSpeedMax();
      if (horizontalSpeed > horizontalSpeedMax && horizontalSpeedMax > 0) {
        // The bridge is too long for such a short jump: jump higher to stay
        // in the air long enough.
        horizontalSpeed = horizontalSpeedMax;
        duration = horizontalDistance / horizontalSpeedMax;
        jumpSpeed =
          heightDifference > 0
            ? gravity * duration + heightDifference / duration
            : Math.sqrt(
                gravity * gravity * duration * duration +
                  2 * gravity * heightDifference
              );
      }
      if (!(duration > 0) || !(jumpSpeed > 0)) {
        return 'crowd';
      }
      this._bridgeCrossing = 'physics';
      this._bridgePhysicsCharacter = physicsCharacter;
      this._bridgeCrossingTime = 0;
      this._bridgeCrossingDuration = duration;
      this._bridgeHorizontalSpeed = horizontalSpeed;
      this._bridgeHasLeftFloor = false;
      // The physics character slows down when no key is pressed: it must
      // keep its speed in the air to land on the end of the bridge.
      this._bridgeOldForwardDeceleration =
        physicsCharacter.getForwardDeceleration();
      this._bridgeOldSidewaysDeceleration =
        physicsCharacter.getSidewaysDeceleration();
      physicsCharacter.setForwardDeceleration(0);
      physicsCharacter.setSidewaysDeceleration(0);
      physicsCharacter.setCurrentFallSpeed(0);
      physicsCharacter.setCurrentJumpSpeed(jumpSpeed);
      this.keepPhysicsCharacterOnBridge(physicsCharacter);
      agent.teleport(bridgeEndOnNavMesh);
      return 'physics';
    }

    private keepPhysicsCharacterOnBridge(
      physicsCharacter: gdjs.PhysicsCharacter3DRuntimeBehavior
    ): void {
      const angle = gdjs.toDegrees(
        Math.atan2(
          this._bridgeToY - this.owner.getY(),
          this._bridgeToX - this.owner.getX()
        )
      );
      physicsCharacter.setForwardAngle(angle);
      physicsCharacter.setCurrentForwardSpeed(this._bridgeHorizontalSpeed);
      physicsCharacter.setCurrentSidewaysSpeed(0);
      this._movementAngle = gdjs.evtTools.common.mod(angle, 360);
      if (this._rotateObject) {
        this.owner.rotateTowardAngle(
          this._movementAngle + this._angleOffset,
          this._angularMaxSpeed
        );
      }
    }

    /**
     * Keep the physics character jumping toward the end of the bridge, until
     * it lands (or should have landed long ago).
     */
    private stepPhysicsBridgeCrossing(timeDelta: float): void {
      const physicsCharacter = this._bridgePhysicsCharacter;
      if (!physicsCharacter || !physicsCharacter.activated()) {
        this.endPhysicsBridgeCrossing();
        return;
      }
      this._bridgeCrossingTime += timeDelta;
      const isOnFloor = physicsCharacter.isOnFloor();
      if (!isOnFloor) {
        this._bridgeHasLeftFloor = true;
      }
      const hasLanded = this._bridgeHasLeftFloor && isOnFloor;
      if (
        hasLanded ||
        this._bridgeCrossingTime > 2 * this._bridgeCrossingDuration + 0.5
      ) {
        this.endPhysicsBridgeCrossing();
        return;
      }
      this.keepPhysicsCharacterOnBridge(physicsCharacter);
      const owner = this.owner;
      this._oldX = owner.getX();
      this._oldY = owner.getY();
      this._oldZ = gdjs.Base3DHandler.is3D(owner) ? owner.getZ() : 0;
    }

    private endPhysicsBridgeCrossing(): void {
      const physicsCharacter = this._bridgePhysicsCharacter;
      if (physicsCharacter) {
        physicsCharacter.setForwardDeceleration(
          this._bridgeOldForwardDeceleration
        );
        physicsCharacter.setSidewaysDeceleration(
          this._bridgeOldSidewaysDeceleration
        );
        physicsCharacter.setCurrentForwardSpeed(0);
      }
      this.endBridgeCrossing();
      // The agent goes on from where the character landed.
      if (this._pathFound && !this._reachedEnd) {
        this.moveTo(
          this.getDestinationX(),
          this.getDestinationY(),
          this.getDestinationZ()
        );
      }
    }

    private endBridgeCrossing(): void {
      this._bridgeCrossing = 'none';
      this._bridge = null;
      this._bridgePhysicsCharacter = null;
    }

    /**
     * Stop crossing a bridge, for instance when the character stops.
     */
    private cancelBridgeCrossing(): void {
      if (this._bridgeCrossing === 'physics') {
        const physicsCharacter = this._bridgePhysicsCharacter;
        if (physicsCharacter) {
          physicsCharacter.setForwardDeceleration(
            this._bridgeOldForwardDeceleration
          );
          physicsCharacter.setSidewaysDeceleration(
            this._bridgeOldSidewaysDeceleration
          );
        }
      }
      this.endBridgeCrossing();
    }

    /**
     * The height of the character on the bridge: a parabola from one end to
     * the other, reaching the jump height of the bridge above its highest
     * end.
     */
    private getBridgeArcZ(x: float, y: float): float {
      const deltaX = this._bridgeToX - this._bridgeFromX;
      const deltaY = this._bridgeToY - this._bridgeFromY;
      const squaredLength = deltaX * deltaX + deltaY * deltaY;
      // The crowd moves the agent to the start of the bridge before
      // crossing it: the character stays on the floor until then.
      const progress =
        squaredLength === 0
          ? 0
          : gdjs.evtTools.common.clamp(
              ((x - this._bridgeFromX) * deltaX +
                (y - this._bridgeFromY) * deltaY) /
                squaredLength,
              0,
              1
            );
      const deltaZ = this._bridgeToZ - this._bridgeFromZ;
      const arcHeight = this._bridgeJumpHeight + Math.abs(deltaZ) / 2;
      return (
        this._bridgeFromZ +
        deltaZ * progress +
        4 * arcHeight * progress * (1 - progress)
      );
    }

    /**
     * Return true while the character crosses a bridge.
     */
    isCrossingBridge(): boolean {
      return this._bridgeCrossing !== 'none';
    }

    /**
     * Return true while the character crosses a bridge with a jump of its
     * physics engine.
     */
    isJumpingOverBridge(): boolean {
      return this._bridgeCrossing === 'physics';
    }

    /**
     * The name of the bridge being crossed, or an empty string.
     */
    getBridgeName(): string {
      return this._bridge ? this._bridge.name : '';
    }

    /** The X position of the end of the bridge the character left. */
    getBridgeStartX(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeFromX : 0;
    }

    /** The Y position of the end of the bridge the character left. */
    getBridgeStartY(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeFromY : 0;
    }

    /** The Z position of the end of the bridge the character left. */
    getBridgeStartZ(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeFromZ : 0;
    }

    /** The X position of the end of the bridge the character goes to. */
    getBridgeEndX(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeToX : 0;
    }

    /** The Y position of the end of the bridge the character goes to. */
    getBridgeEndY(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeToY : 0;
    }

    /** The Z position of the end of the bridge the character goes to. */
    getBridgeEndZ(): float {
      return this._bridgeCrossing !== 'none' ? this._bridgeToZ : 0;
    }

    getRadius(): float {
      return (
        this._radius ||
        Math.min(this.owner.getWidth(), this.owner.getHeight()) / 2
      );
    }

    setAcceleration(acceleration: float): void {
      this._crowdAgentParams.maxAcceleration = acceleration;
      if (this._agent) {
        this._agent.setParameters(this._crowdAgentParams);
      }
    }

    getAcceleration(): float {
      return this._crowdAgentParams.maxAcceleration || 0;
    }

    setMaxSpeed(maxSpeed: float): void {
      this._crowdAgentParams.maxSpeed = maxSpeed;
      if (this._agent) {
        this._agent.setParameters(this._crowdAgentParams);
      }
    }

    getMaxSpeed(): float {
      return this._crowdAgentParams.maxSpeed || 0;
    }

    setSpeed(speed: float): void {
      if (this._agent) {
        const velocityX = this._agent.raw.get_vel(0);
        const velocityY = this._agent.raw.get_vel(1);
        const velocityZ = this._agent.raw.get_vel(2);
        const oldSpeed = Math.hypot(velocityX, velocityY, velocityZ);
        if (oldSpeed === 0) {
          this._agent.requestMoveVelocity({ x: speed, y: 0, z: 0 });
        } else {
          const ratio = speed / oldSpeed;

          this._agent.raw.set_vel(0, velocityX * ratio);
          this._agent.raw.set_vel(1, velocityY * ratio);
          this._agent.raw.set_vel(2, velocityZ * ratio);
        }
      }
    }

    getSpeed(): float {
      if (!this._agent) {
        return 0;
      }
      const velocity = this._agent.desiredVelocity();

      return Math.hypot(velocity.x, velocity.y, velocity.z);
    }

    getMovementAngle(): float {
      return this._movementAngle;
    }

    movementAngleIsAround(degreeAngle: float, tolerance: float): boolean {
      return (
        Math.abs(
          gdjs.evtTools.common.angleDifference(this._movementAngle, degreeAngle)
        ) <= tolerance
      );
    }

    setAngularMaxSpeed(angularMaxSpeed: float): void {
      this._angularMaxSpeed = angularMaxSpeed;
    }

    getAngularMaxSpeed(): float {
      return this._angularMaxSpeed;
    }

    setAngleOffset(angleOffset: float): void {
      this._angleOffset = angleOffset;
    }

    getAngleOffset(): float {
      return this._angleOffset;
    }

    setRotateObject(allow: boolean): void {
      this._rotateObject = allow;
    }

    isObjectRotated(): boolean {
      return this._rotateObject;
    }

    getNodeX(index: integer): float {
      if (index < this._path.length) {
        return this._path[index].x;
      }
      return 0;
    }

    getNodeY(index: integer): float {
      if (index < this._path.length) {
        return this._path[index].y;
      }
      return 0;
    }

    getNodeZ(index: integer): float {
      if (index < this._path.length) {
        return this._path[index].z;
      }
      return 0;
    }

    getNextNodeIndex(): integer {
      if (!this._agent) {
        return 0;
      }
      const remainingNodes = this._agent.raw.ncorners;
      return remainingNodes === 0
        ? this._path.length - 1
        : this._path.length - remainingNodes;
    }

    getNodeCount(): integer {
      return this._path.length;
    }

    getNextNodeX(): float {
      if (this._path.length === 0) {
        return 0;
      }
      const nextNodeIndex = this.getNextNodeIndex();
      return this._path[nextNodeIndex].x;
    }

    getNextNodeY(): float {
      if (this._path.length === 0) {
        return 0;
      }
      const nextNodeIndex = this.getNextNodeIndex();
      return this._path[nextNodeIndex].y;
    }

    getNextNodeZ(): float {
      if (this._path.length === 0) {
        return 0;
      }
      const nextNodeIndex = this.getNextNodeIndex();
      return this._path[nextNodeIndex].z;
    }

    getPreviousNodeIndex(): integer {
      if (!this._agent) {
        return 0;
      }
      const remainingNodes = this._agent.raw.ncorners;
      return remainingNodes === this._path.length
        ? 0
        : this._path.length - remainingNodes - 1;
    }

    getPreviousNodeX(): float {
      if (this._path.length < 2) {
        return 0;
      }
      const previousNodeIndex = this.getPreviousNodeIndex();
      return this._path[previousNodeIndex].x;
    }

    getPreviousNodeY(): float {
      if (this._path.length < 2) {
        return 0;
      }
      const previousNodeIndex = this.getPreviousNodeIndex();
      return this._path[previousNodeIndex].y;
    }

    getPreviousNodeZ(): float {
      if (this._path.length < 2) {
        return 0;
      }
      const previousNodeIndex = this.getPreviousNodeIndex();
      return this._path[previousNodeIndex].z;
    }

    getDestinationX(): float {
      if (this._path.length === 0) {
        return 0;
      }
      return this._path[this._path.length - 1].x;
    }

    getDestinationY(): float {
      if (this._path.length === 0) {
        return 0;
      }
      return this._path[this._path.length - 1].y;
    }

    getDestinationZ(): float {
      if (this._path.length === 0) {
        return 0;
      }
      return this._path[this._path.length - 1].z;
    }

    /**
     * Return true if the latest call to moveTo succeeded.
     */
    pathFound(): boolean {
      return this._pathFound;
    }

    /**
     * Return true if the object reached its destination.
     */
    destinationReached(): boolean {
      return this._reachedEnd;
    }
  }
  gdjs.registerBehavior(
    'NavMeshPathfinding::NavMeshCharacterBehavior',
    gdjs.NavMeshCharacterRuntimeBehavior
  );
}
