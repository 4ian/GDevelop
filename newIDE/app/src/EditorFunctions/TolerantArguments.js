// @flow
import { type EditorFunction } from './index';
import {
  addNotesToOutput,
  resolveNamesInArguments,
  type TolerantNameArguments,
} from './TolerantNames';

type FilledArguments = {| args: any, notes: Array<string> |};

/**
 * What a model leaves out or writes in another form in the arguments of the
 * instances functions, when what it means is not in doubt: positions and
 * sizes as arrays or `{ x, y, z }`, no layer (the base layer), no brush.
 */
export const fillInstancesArguments = (args: any): FilledArguments => {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    return { args, notes: [] };
  const filledArgs: { [string]: any } = { ...args };
  ['brush_position', 'brush_end_position', 'instances_size'].forEach(name => {
    const value = filledArgs[name];
    if (!value || typeof value !== 'object') return;
    const numbers = Array.isArray(value)
      ? value
      : [value.x, value.y, value.z].filter(number => number !== undefined);
    if (
      numbers.length >= 2 &&
      numbers.every(number => typeof number === 'number')
    )
      filledArgs[name] = numbers.join(',');
  });
  const notes: Array<string> = [];
  // Only for new instances: existing ones would be moved to the base layer,
  // and an erase would be the one of that layer.
  if (
    typeof filledArgs.layer_name !== 'string' &&
    !filledArgs.existing_instance_ids &&
    filledArgs.brush_kind !== 'erase'
  ) {
    filledArgs.layer_name = '';
    notes.push('`layer_name` was missing: the base layer ("") was used.');
  }
  if (typeof filledArgs.brush_kind === 'string')
    return { args: filledArgs, notes };

  filledArgs.brush_kind =
    filledArgs.existing_instance_ids && !filledArgs.brush_position
      ? 'none'
      : filledArgs.brush_end_position
      ? 'line'
      : 'point';
  return {
    args: filledArgs,
    notes: [
      ...notes,
      `\`brush_kind\` was missing: the "${
        filledArgs.brush_kind
      }" brush was used.`,
    ],
  };
};

/** A variable is the one of what the call names: an instance, an object, a scene, else the game. */
export const fillVariableArguments = (args: any): FilledArguments => {
  if (
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    typeof args.variable_scope === 'string'
  )
    return { args, notes: [] };
  const scope: any = args.scope;
  const variableScope = args.instance_id
    ? 'instance'
    : args.object_name
    ? 'object'
    : args.scene_name || (scope && scope.type !== 'project')
    ? 'scene'
    : 'global';
  return {
    args: { ...args, variable_scope: variableScope },
    notes: [
      `\`variable_scope\` was missing: "${variableScope}" was used. Pass "global" for a variable of the whole game.`,
    ],
  };
};

/**
 * Makes an editor function accept what a model gets wrong in its arguments
 * without any doubt on what it means (see `resolveNamesInArguments`), and say
 * in its result what was used instead. The names of things to create are
 * never touched: only the arguments listed in `nameArguments`.
 */
export const withTolerantArguments = (
  editorFunction: EditorFunction,
  nameArguments: TolerantNameArguments,
  fillArguments?: (args: any) => FilledArguments
): EditorFunction => {
  const { renderForEditor } = editorFunction;
  return {
    ...editorFunction,
    renderForEditor:
      renderForEditor && fillArguments
        ? options =>
            renderForEditor({
              ...options,
              args: fillArguments(options.args).args,
            })
        : renderForEditor,
    launchFunction: async options => {
      const filled = fillArguments
        ? fillArguments(options.args)
        : { args: options.args, notes: [] };
      const resolved = resolveNamesInArguments(
        options.project,
        filled.args,
        nameArguments
      );
      const output = await editorFunction.launchFunction({
        ...options,
        args: resolved.args,
      });
      return addNotesToOutput(output, [...filled.notes, ...resolved.notes]);
    },
  };
};

export const objectNameArgument: TolerantNameArguments = {
  object: 'object_name',
};
export const behaviorNameArguments: TolerantNameArguments = {
  object: 'object_name',
  behavior: 'behavior_name',
};
export const instancesNameArguments: TolerantNameArguments = {
  object: 'object_name',
  layer: 'layer_name',
};
