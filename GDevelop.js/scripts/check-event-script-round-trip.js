/**
 * Check that the projects and extensions found in folders can be saved with
 * their events as EventScript, and read back, without any change. Run
 * `npm install` in newIDE/app before.
 *
 * Usage: node check-event-script-round-trip.js <file or folder>...
 *   [--shard 1/4] Only check a part of the files.
 */
const fs = require('fs');
const path = require('path');
const newIDEPath = path.join(__dirname, '../../newIDE/app');
const initializeGDevelopJs = require(path.join(newIDEPath, 'public/libGD.js'));
const makeExtensionsLoader = require(
  path.join(newIDEPath, 'src/JsExtensionsLoader/LocalJsExtensionsLoader.js')
);

const args = process.argv.slice(2);
const shardOption = args.indexOf('--shard');
const [shard, shardsCount] = (
  shardOption === -1 ? '1/1' : args.splice(shardOption, 2)[1]
)
  .split('/')
  .map(Number);

const findJsonFiles = (fileOrFolder) =>
  fs.statSync(fileOrFolder).isDirectory()
    ? fs
        .readdirSync(fileOrFolder)
        .filter((name) => name !== 'node_modules' && name !== '.git')
        .flatMap((name) => findJsonFiles(path.join(fileOrFolder, name)))
    : fileOrFolder.endsWith('.json')
      ? [fileOrFolder]
      : [];

const readProjectOrExtension = (file) => {
  try {
    const content = JSON.parse(fs.readFileSync(file, 'utf8'));
    return content.layouts || content.eventsFunctions ? content : null;
  } catch (error) {
    return null; // Other kind of file.
  }
};

/** All the `events` arrays, except the sub-events of JSON events. */
const findEventsArrays = (value) =>
  !value || typeof value !== 'object'
    ? []
    : Object.keys(value).flatMap((key) =>
        key === 'events' && Array.isArray(value[key])
          ? [value[key]]
          : findEventsArrays(value[key])
      );

/**
 * Remove the values of the hidden parameters, and the empty parameters at the
 * end of the instructions: they are not kept, and have no effect.
 */
const removeUnusedParameters = (gd, value, isCondition = false) => {
  if (Array.isArray(value))
    return value.map((item) => removeUnusedParameters(gd, item, isCondition));
  if (!value || typeof value !== 'object') return value;
  const newValue = {};
  for (const key of Object.keys(value))
    newValue[key] = removeUnusedParameters(
      gd,
      value[key],
      key === 'subInstructions' ? isCondition : /conditions$/i.test(key)
    );
  if (value.type && value.type.value && value.parameters) {
    const metadata = gd.MetadataProvider[
      isCondition ? 'getConditionMetadata' : 'getActionMetadata'
    ](gd.JsPlatform.get(), value.type.value);
    const parameters = value.parameters.map((parameter, index) =>
      !gd.MetadataProvider.isBadInstructionMetadata(metadata) &&
      (index >= metadata.getParametersCount() ||
        metadata.getParameter(index).isCodeOnly())
        ? ''
        : parameter
    );
    while (parameters[parameters.length - 1] === '') parameters.pop();
    newValue.parameters = parameters;
  }
  return newValue;
};

const makeCheck = (gd) => {
  const serializeProject = (project) => {
    const element = new gd.SerializerElement();
    project.serializeTo(element);
    const json = gd.Serializer.toJSON(element);
    element.delete();
    return json;
  };
  const unserialize = (content, callback) => {
    const element = gd.Serializer.fromJSObject(content);
    callback(element);
    element.delete();
  };

  /** @returns {string[]} The problems found. */
  return (content) => {
    const problems = [];
    const project = gd.ProjectHelper.createNewGDJSProject();
    unserialize(content, (element) => {
      if (content.layouts) project.unserializeFrom(element);
      else
        project
          .insertNewEventsFunctionsExtension(content.name, 0)
          .unserializeFrom(project, element);
    });
    project.setEventsSavedAsEventScript(false);
    const json = serializeProject(project);
    project.setEventsSavedAsEventScript(true);
    const eventScriptJson = serializeProject(project);
    project.delete();

    const contentWithEventScript = JSON.parse(eventScriptJson);
    const eventsArrays = findEventsArrays(contentWithEventScript);
    if (
      eventsArrays.some((events) => events.some((e) => typeof e !== 'string'))
    )
      problems.push('some events were kept as JSON');

    const readProject = gd.ProjectHelper.createNewGDJSProject();
    unserialize(contentWithEventScript, (element) =>
      readProject.unserializeFrom(element)
    );
    problems.push(...readProject.getEventsReadingErrors().toJSArray());
    if (serializeProject(readProject) !== eventScriptJson)
      problems.push('the EventScript is different after being read');
    readProject.setEventsSavedAsEventScript(false);
    const [expectedJson, readJson] = [json, serializeProject(readProject)].map(
      (text) => JSON.stringify(removeUnusedParameters(gd, JSON.parse(text)))
    );
    if (readJson !== expectedJson)
      problems.push('the JSON is different after being read from EventScript');
    readProject.delete();

    return problems;
  };
};

initializeGDevelopJs({ print: () => {} }).then(async (gd) => {
  await makeExtensionsLoader({
    gd,
    filterExamples: true,
    onFindGDJS: async () => ({
      gdjsRoot: path.join(newIDEPath, 'resources/GDJS'),
    }),
  }).loadAllExtensions((text) => text);

  const check = makeCheck(gd);
  const files = args
    .flatMap(findJsonFiles)
    .filter((_, index) => index % shardsCount === shard - 1);
  let checksCount = 0;
  let failuresCount = 0;
  for (const file of files) {
    const content = readProjectOrExtension(file);
    if (!content) continue;
    checksCount++;
    const problems = check(content);
    if (problems.length) {
      failuresCount++;
      console.error(`❌ ${file}\n   ${problems.join('\n   ')}`);
    }
  }
  console.log(
    `${checksCount - failuresCount}/${checksCount} projects and extensions are the same after being saved with EventScript.`
  );
  process.exit(failuresCount ? 1 : 0);
});
