// Make sure that the naming convention for methods of GDevelop
// classes is camelCase (instead of PascalCase) and rename methods
// with special names (like `WRAPPED_`, `STATIC_`...).
var adaptNamingConventions = function (gd) {
  function uncapitalizeFirstLetter(method) {
    return method.charAt(0).toLowerCase() + method.slice(1);
  }

  function removePrefix(method, prefix) {
    if (method.indexOf(prefix) !== 0) return method;

    return method.replace(prefix, '');
  }

  function adaptClassMethods(object) {
    var proto = object.prototype;
    for (var method in proto) {
      if (method && proto.hasOwnProperty(method)) {
        var newName = method;
        var addToModule = false;
        var addToObject = false;

        //Detect static methods
        if (method.indexOf('STATIC_') === 0) {
          newName = removePrefix(newName, 'STATIC_');
          addToObject = true;
        }

        //Detect free functions
        if (method.indexOf('FREE_') === 0) {
          newName = removePrefix(newName, 'FREE_');
          addToModule = true;
        }

        //Remove prefix used for custom code generation
        newName = removePrefix(newName, 'MAP_');
        newName = removePrefix(newName, 'WRAPPED_');
        if (newName.indexOf('CLONE_') === 0) {
          newName = 'clone';
        }

        //Normalize method name
        newName = uncapitalizeFirstLetter(newName);
        if (newName !== method) {
          proto[newName] = proto[method];
          delete proto[method];
        }

        if (addToObject) {
          object[newName] = proto[newName];
        }

        if (addToModule) {
          gd[newName] = (function (fct) {
            return function () {
              //Simulate a free function
              if (arguments.length === 0) return fct();
              var args = [];
              Array.prototype.push.apply(args, arguments);
              args.shift();

              return fct.apply(arguments[0], args);
            };
          })(proto[newName]);
        }
      }
    }

    //Offer a delete method that does what gd.destroy does.
    proto.delete = function () {
      // Capture destruction context before the pointer is invalidated.
      // The stack trace is captured now, but only formatted if it's read (which
      // is slow, and numerous objects are deleted when loading extensions).
      const error = new Error('Object destroyed here');
      this._jsDestructionContext = {
        source: 'js',
        get stack() {
          return error.stack;
        },
        time: Date.now(),
      };
      gd.destroy(this);
      this.ptr = 0;
    };
  }

  for (var gdClass in gd) {
    if (gd.hasOwnProperty(gdClass)) {
      if (typeof gd[gdClass] !== 'function') continue;
      if (!gd[gdClass].prototype) continue;
      if (!gd[gdClass].prototype.hasOwnProperty('__class__')) continue;

      adaptClassMethods(gd[gdClass]);
    }
  }

  gd.Object = gd.gdObject; //Renaming was done to avoid clashing with javascript Object.
  gd.initializePlatforms = gd.ProjectHelper.prototype.initializePlatforms;

  //Provide shortcuts for casts:
  gd.asStandardEvent = function (evt) {
    return gd.castObject(evt, gd.StandardEvent);
  };
  gd.asElseEvent = function (evt) {
    return gd.castObject(evt, gd.ElseEvent);
  };
  gd.asRepeatEvent = function (evt) {
    return gd.castObject(evt, gd.RepeatEvent);
  };
  gd.asWhileEvent = function (evt) {
    return gd.castObject(evt, gd.WhileEvent);
  };
  gd.asForEachEvent = function (evt) {
    return gd.castObject(evt, gd.ForEachEvent);
  };
  gd.asForEachChildVariableEvent = function (evt) {
    return gd.castObject(evt, gd.ForEachChildVariableEvent);
  };
  gd.asCommentEvent = function (evt) {
    return gd.castObject(evt, gd.CommentEvent);
  };
  gd.asGroupEvent = function (evt) {
    return gd.castObject(evt, gd.GroupEvent);
  };
  gd.asLinkEvent = function (evt) {
    return gd.castObject(evt, gd.LinkEvent);
  };
  gd.asJsCodeEvent = function (evt) {
    return gd.castObject(evt, gd.JsCodeEvent);
  };
  gd.asPlatform = function (evt) {
    return gd.castObject(evt, gd.Platform);
  };

  gd.asSpriteConfiguration = function (evt) {
    return gd.castObject(evt, gd.SpriteObject);
  };
  gd.asTiledSpriteConfiguration = function (evt) {
    return gd.castObject(evt, gd.TiledSpriteObject);
  };
  gd.asPanelSpriteConfiguration = function (evt) {
    return gd.castObject(evt, gd.PanelSpriteObject);
  };
  gd.asTextObjectConfiguration = function (evt) {
    return gd.castObject(evt, gd.TextObject);
  };
  gd.asShapePainterConfiguration = function (evt) {
    return gd.castObject(evt, gd.ShapePainterObject);
  };
  gd.asAdMobConfiguration = function (evt) {
    return gd.castObject(evt, gd.AdMobObject);
  };
  gd.asTextEntryObject = function (evt) {
    return gd.castObject(evt, gd.TextEntryObject);
  };
  gd.asParticleEmitterConfiguration = function (evt) {
    return gd.castObject(evt, gd.ParticleEmitterObject);
  };
  gd.asObjectJsImplementation = function (evt) {
    return gd.castObject(evt, gd.ObjectJsImplementation);
  };
  gd.asCustomObjectConfiguration = function (evt) {
    return gd.castObject(evt, gd.CustomObjectConfiguration);
  };
  gd.asModel3DConfiguration = function (evt) {
    return gd.castObject(evt, gd.Model3DObjectConfiguration);
  };
  gd.asSpineConfiguration = function (evt) {
    return gd.castObject(evt, gd.SpineObjectConfiguration);
  };

  gd.asImageResource = function (evt) {
    return gd.castObject(evt, gd.ImageResource);
  };

  //Convenience methods:
  gd.VectorString.prototype.toJSArray = function () {
    var arr = [];
    var size = this.size();
    for (var i = 0; i < size; ++i) {
      arr.push(this.at(i));
    }
    return arr;
  };

  gd.VectorInt.prototype.toJSArray = function () {
    var arr = [];
    var size = this.size();
    for (var i = 0; i < size; ++i) {
      arr.push(this.at(i));
    }
    return arr;
  };

  // Add gd.Serializer.fromJSObject which is much faster than manually parsing
  // JSON with gd.Serializer.fromJSON.
  const elementFromJSObject = function (object, element) {
    if (typeof object === 'number') {
      element.setDoubleValue(object);
    } else if (typeof object === 'string') {
      element.setStringValue(object);
    } else if (typeof object === 'boolean') {
      element.setBoolValue(object);
    } else if (Array.isArray(object)) {
      element.considerAsArray();
      for (var i = 0; i < object.length; ++i) {
        var item = element.addChild('');
        elementFromJSObject(object[i], item);
      }
    } else if (typeof object === 'object') {
      for (var childName in object) {
        if (object.hasOwnProperty(childName)) {
          var child = element.addChild(childName);
          elementFromJSObject(object[childName], child);
        }
      }
    }
  };

  gd.Serializer.fromJSObject = function (object) {
    var element = new gd.SerializerElement();
    elementFromJSObject(object, element);

    return element;
  };

  const valueToJSObject = function (serializerValue) {
    // TODO: use getRaw to avoid conversions
    if (serializerValue.isBoolean()) return serializerValue.getBool();
    else if (serializerValue.isDouble()) return serializerValue.getDouble();
    else if (serializerValue.isInt()) return serializerValue.getInt();
    else if (serializerValue.isString()) {
      return serializerValue.getRawString();
    }

    return null;
  };

  gd.Serializer.toJSObject = function (element) {
    if (!element.isValueUndefined()) {
      return valueToJSObject(element.getValue());
    } else if (element.consideredAsArray()) {
      const array = [];

      const children = element.getAllChildren();
      const childrenCount = children.size();
      for (let i = 0; i < childrenCount; ++i) {
        // TODO: double check usage of shared_ptr
        const sharedPtrSerializerElement =
          children.getSharedPtrSerializerElement(i);
        const serializerElement = sharedPtrSerializerElement.get();
        array.push(gd.Serializer.toJSObject(serializerElement));
        sharedPtrSerializerElement.reset();
      }

      return array;
    } else {
      const object = {};

      const attributes = element.getAllAttributes();
      const attributeNames = attributes.keys();

      for (let i = 0; i < attributeNames.size(); ++i) {
        const name = attributeNames.at(i);
        const serializerValue = attributes.get(name);
        object[name] = valueToJSObject(element.getValue());
      }

      const children = element.getAllChildren();
      const childrenCount = children.size();
      for (let i = 0; i < childrenCount; ++i) {
        // TODO: double check usage of shared_ptr
        const name = children.getString(i);
        const sharedPtrSerializerElement =
          children.getSharedPtrSerializerElement(i);
        const serializerElement = sharedPtrSerializerElement.get();
        object[name] = gd.Serializer.toJSObject(serializerElement);
        sharedPtrSerializerElement.reset();
      }
      return object;
    }
    return null;
  };

  //Preserve backward compatibility with some alias for methods:
  gd.VectorString.prototype.get = gd.VectorString.prototype.at;
  gd.VectorPlatformExtension.prototype.get =
    gd.VectorPlatformExtension.prototype.at;
  gd.InstructionsList.prototype.push_back = function (e) {
    this.insert(e, this.size() - 1);
  };

  // A deep clone function for the `content` of `ObjectJsImplementation`.
  function deepClone(obj) {
    // Handle null, undefined, and non-object values
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    // Handle Date
    if (obj instanceof Date) {
      return new Date(obj.getTime());
    }

    // Handle Array
    if (Array.isArray(obj)) {
      const clonedArr = [];
      for (let i = 0; i < obj.length; i++) {
        clonedArr.push(deepClone(obj[i]));
      }
      return clonedArr;
    }

    // Handle Objects
    const clonedObj = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        // Ensure key is directly on obj
        clonedObj[key] = deepClone(obj[key]);
      }
    }

    return clonedObj;
  }

  gd._deepCloneForObjectJsImplementationContent = function (obj) {
    return deepClone(obj);
  };

  return gd;
};

adaptNamingConventions(Module);

// --- Use-after-free detection ---

/**
 * Error thrown when code attempts to use a C++/WebIDL object after it has
 * been destroyed (use-after-free). This can happen when:
 * - JS calls a method on a wrapper whose delete() was already called (ptr is 0)
 * - C++ internally deleted the object but a JS wrapper still references it
 */
class UseAfterFreeError extends Error {
  constructor({ message, useAfterFreeContext }) {
    super(message);
    this.name = 'UseAfterFreeError';
    this.useAfterFreeContext = useAfterFreeContext;
  }
}

Module.UseAfterFreeError = UseAfterFreeError;

/**
 * Maps integer call-context IDs to human-readable labels like
 * "Project.removeLayout". Built during patchClassesForUseAfterFreeDetection,
 * read at error time (cold path only).
 *
 * ID 0 is reserved for "no context set" — it is the default value when no
 * wrapped JS method is currently executing (reset after each call returns).
 * @type {string[]}
 */
const callContextLabels = ['<no context set>'];

/**
 * Check that an Emscripten WebIDL object is still alive.
 * Throws UseAfterFreeError if the object has been destroyed.
 *
 * @param {object} obj - The WebIDL wrapper object.
 * @param {string} label - Method name for the error message.
 * @param {object} gd - The Module/gd object.
 * @param {{name: string, handle: number}|null} trackedClass - The C++ class if tracked, null otherwise.
 */
function assertAlive(obj, label, gd, trackedClass) {
  if (!obj.ptr) {
    const destructionContext = obj._jsDestructionContext;
    if (destructionContext) {
      let message = `${label}: object was already destroyed from JavaScript (ptr is 0, _jsDestructionContext is set).`;

      throw new UseAfterFreeError({
        message,
        useAfterFreeContext: {
          timeSinceDestroyedInMs: Math.round(
            performance.now() - destructionContext.time
          ),
          destroyedBy: destructionContext.stack,
          trackedClassName: trackedClass ? trackedClass.name : undefined,
        },
      });
    } else {
      let message = `${label}: object is a null pointer and might never have been alive (ptr is 0, _jsDestructionContext is not set).`;

      throw new UseAfterFreeError({
        message,
        useAfterFreeContext: {
          possiblyNeverAlive: true,
          trackedClassName: trackedClass ? trackedClass.name : undefined,
        },
      });
    }
  }
  if (trackedClass === null) return;
  if (!trackedClass.handle) {
    // Can't be done earlier: classes are patched before the WebAssembly
    // module is ready.
    trackedClass.handle = gd.MemoryTrackedRegistry.getClassHandle(
      trackedClass.name
    );
  }
  if (
    gd.MemoryTrackedRegistry.isDeadForClassHandle(obj.ptr, trackedClass.handle)
  ) {
    const className = trackedClass.name;
    let message = `${label}: C++ object (${className}) was destroyed on C++ side but JavaScript wrapper still exists (ptr is not 0) and was about to be used (this exception was thrown instead).`;

    // Gather information about how/when the object was destroyed and last proper usage.
    let destroyedByCallTo = 'unknown';
    const deadContextId = gd.MemoryTrackedRegistry.getDeadContextId(
      obj.ptr,
      className
    );
    if (deadContextId >= 0) {
      destroyedByCallTo =
        callContextLabels[deadContextId] || `unknown (id=${deadContextId})`;
    }

    let timeSinceDestroyedInMs = undefined;
    const deadContextTimeMs = gd.MemoryTrackedRegistry.getDeadContextTimeMs(
      obj.ptr,
      className
    );
    if (deadContextTimeMs > 0) {
      // The C++ side uses emscripten_get_now() which maps to performance.now().
      timeSinceDestroyedInMs = Math.round(
        performance.now() - deadContextTimeMs
      );
    }

    let lastSuccessfulCallToThisWrapper = undefined;
    if (obj._lastSuccessfulCall) {
      lastSuccessfulCallToThisWrapper = `${className}.${obj._lastSuccessfulCall}`;
    }

    throw new UseAfterFreeError({
      message,
      useAfterFreeContext: {
        destroyedByCallTo,
        timeSinceDestroyedInMs,
        lastSuccessfulCallToThisWrapper,
      },
    });
  }
}

/**
 * Patch all WebIDL classes to check for use-after-free before every method call.
 * Also assigns an integer call-context ID to each method (including delete) and
 * sets it on the C++ side before calling into WASM, so that
 * MemoryTrackedRegistry::remove() can capture which JS call triggered each
 * destruction.
 *
 * @param {object} gd - The Module/gd object (after adaptNamingConventions).
 * @param {{skippedClassNames: Set<string>, trackedClassNames: Map<string, string>, verbose: boolean}}
 */
function patchClassesForUseAfterFreeDetection(
  gd,
  { skippedClassNames, trackedClassNames, verbose }
) {
  let patchedCount = 0;
  // Start at 1 because ID 0 is reserved for "<no context set>".
  let nextContextId = 1;
  const setCurrentCallContextId =
    gd.MemoryTrackedRegistry.setCurrentCallContextId.bind(
      gd.MemoryTrackedRegistry
    );

  for (const gdClass in gd) {
    if (!gd.hasOwnProperty(gdClass)) continue;
    if (typeof gd[gdClass] !== 'function') continue;
    if (!gd[gdClass].prototype) continue;
    if (!gd[gdClass].prototype.hasOwnProperty('__class__')) continue;
    if (skippedClassNames.has(gdClass)) continue;

    const proto = gd[gdClass].prototype;

    // Determine if this class is tracked in C++. The value is the class name
    // registered in MemoryTrackedRegistry, which can differ from the JS class
    // name (e.g. all event classes are tracked as "BaseEvent").
    const className = trackedClassNames.get(gdClass) || null;

    const trackedClass =
      className !== null ? { name: className, handle: 0 } : null;

    // Store the class on the prototype so that assertObjectAlive can
    // look it up at runtime without requiring callers to know it.
    if (trackedClass !== null) {
      proto._memoryTrackedClass = trackedClass;
    }

    Object.getOwnPropertyNames(proto).forEach((methodName) => {
      // Skip internal Emscripten methods (constructor, __destroy__, __class__).
      // Note: delete is handled separately below.
      if (
        methodName === 'constructor' ||
        methodName === '__destroy__' ||
        methodName === '__class__' ||
        methodName === 'delete'
      )
        return;

      const desc = Object.getOwnPropertyDescriptor(proto, methodName);
      if (!desc || typeof desc.value !== 'function') return;

      // Assign a call-context ID for this (class, method) pair.
      const contextId = nextContextId++;
      callContextLabels[contextId] = gdClass + '.' + methodName;

      // Wrap the method with:
      // 1. A liveness check (assertAlive).
      // 2. Setting the call-context ID on the C++ side (~50-100ns) so
      //    MemoryTrackedRegistry::remove() knows which JS call triggered
      //    any destruction that occurs during this method.
      // 3. For tracked classes, recording the last successful method name
      //    on the wrapper for richer error messages.
      proto[methodName] = (function (
        original,
        wrappedMethodName,
        wrappedClassName,
        wrappedTrackedClass,
        wrappedContextId
      ) {
        return function useAfterFreeDetectionWrapper() {
          assertAlive(
            this,
            wrappedClassName
              ? wrappedClassName + '.' + wrappedMethodName
              : wrappedMethodName,
            gd,
            wrappedTrackedClass
          );
          setCurrentCallContextId(wrappedContextId);
          var result = original.apply(this, arguments);
          setCurrentCallContextId(0);
          if (wrappedClassName) {
            this._lastSuccessfulCall = wrappedMethodName;
          }
          return result;
        };
      })(desc.value, methodName, className, trackedClass, contextId);
    });

    // Wrap delete() to set the call-context ID before calling gd.destroy().
    // This is critical: when delete() is called on a tracked object, any
    // child destructions in C++ will be attributed to "ClassName.delete"
    // rather than being attributed to nothing.
    if (typeof proto.delete === 'function') {
      const deleteContextId = nextContextId++;
      callContextLabels[deleteContextId] = gdClass + '.delete';
      const originalDelete = proto.delete;
      proto.delete = (function (wrappedOriginalDelete, wrappedDeleteContextId) {
        return function deleteWithContextId() {
          setCurrentCallContextId(wrappedDeleteContextId);
          var result = wrappedOriginalDelete.apply(this, arguments);
          setCurrentCallContextId(0);
          return result;
        };
      })(originalDelete, deleteContextId);
    }

    patchedCount++;
  }

  if (verbose) {
    console.log(
      `[UseAfterFreeDetection] Patched ${patchedCount} classes (${trackedClassNames.size} tracked in C++, ${nextContextId} call-context IDs assigned).`
    );
  }
}

patchClassesForUseAfterFreeDetection(Module, {
  skippedClassNames: new Set([]),
  // Maps each JS class name to the class name registered in
  // MemoryTrackedRegistry (via the MemoryTracked member in the C++ class
  // header) - usually the same, but subclasses can be tracked by their base
  // class (e.g. all event classes are tracked as "BaseEvent").
  // If adding new classes, also add them to `MemoryTrackedRegistryDialog`.
  trackedClassNames: new Map([
    ['Project', 'Project'],
    ['Layout', 'Layout'],
    ['gdObject', 'gdObject'],
    ['Behavior', 'Behavior'],
    ['BehaviorsSharedData', 'BehaviorsSharedData'],
    ['EffectsContainer', 'EffectsContainer'],
    ['InitialInstancesContainer', 'InitialInstancesContainer'],
    ['LayersContainer', 'LayersContainer'],
    ['ExtensionFolderOrExtension', 'ExtensionFolderOrExtension'],
    [
      'ExternalEventsFolderOrExternalEvents',
      'ExternalEventsFolderOrExternalEvents',
    ],
    [
      'ExternalLayoutFolderOrExternalLayout',
      'ExternalLayoutFolderOrExternalLayout',
    ],
    ['LayoutFolderOrLayout', 'LayoutFolderOrLayout'],
    ['ObjectFolderOrObject', 'ObjectFolderOrObject'],
    ['ObjectGroupsContainer', 'ObjectGroupsContainer'],
    ['ObjectsContainer', 'ObjectsContainer'],
    ['TestFolderOrTest', 'TestFolderOrTest'],
    ['VariablesContainer', 'VariablesContainer'],
    ['BaseEvent', 'BaseEvent'],
    ['StandardEvent', 'BaseEvent'],
    ['ElseEvent', 'BaseEvent'],
    ['RepeatEvent', 'BaseEvent'],
    ['WhileEvent', 'BaseEvent'],
    ['ForEachEvent', 'BaseEvent'],
    ['ForEachChildVariableEvent', 'BaseEvent'],
    ['CommentEvent', 'BaseEvent'],
    ['GroupEvent', 'BaseEvent'],
    ['LinkEvent', 'BaseEvent'],
    ['JsCodeEvent', 'BaseEvent'],
  ]),
  verbose: false,
});

/**
 * Check that an Emscripten object is still alive, i.e. not destroyed from
 * JavaScript (ptr is 0) or from C++ (only for memory-tracked classes).
 *
 * In theory, a dead object should never be accessed. In practice this can
 * help prevent stale references to objects (deleted by JS: ptr will be 0,
 * or deleted in C++, only for tracked classes).
 * This is used just to add extra protection and should usually not be useful.
 *
 * @param {object} obj - The Emscripten wrapper object.
 * @throws {UseAfterFreeError} if the object is dead.
 */
Module.assertObjectAlive = function assertObjectAlive(obj) {
  assertAlive(
    obj,
    'assertObjectAlive',
    Module,
    obj._memoryTrackedClass || null
  );
};
