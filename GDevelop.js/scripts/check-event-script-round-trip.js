/**
 * Check that the projects and extensions found in folders can be saved with
 * their events as EventScript, and read back, without any change.
 *
 * Usage: node check-event-script-round-trip.js <file or folder>...
 *   [--libgd <file>] The libGD.js to use (by default, the one built locally).
 *   [--shard 1/4]    Only check a part of the files.
 *   [--stats <file>] Write the size of each file (in both formats) as JSON.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const args = process.argv.slice(2);
const takeOption = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? null : args.splice(index, 2)[1];
};
const [shard, shardsCount] = (takeOption('--shard') || '1/1')
  .split('/')
  .map(Number);
const statsFile = takeOption('--stats');
const initializeGDevelopJs = require(
  path.resolve(
    takeOption('--libgd') ||
      path.join(__dirname, '../../Binaries/embuild/GDevelop.js/libGD.js')
  )
);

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

const getSizes = (content) => {
  const minified = JSON.stringify(content);
  const indented = JSON.stringify(content, null, 2);
  return {
    minified: Buffer.byteLength(minified),
    indented: Buffer.byteLength(indented),
    zipped: zlib.gzipSync(minified).length,
  };
};

const makeTools = (gd) => {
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
  const check = (content, stats) => {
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
    if (serializeProject(readProject) !== json)
      problems.push('the JSON is different after being read from EventScript');
    readProject.delete();

    const lines = eventsArrays.flat();
    const jsonContent = JSON.parse(json);
    Object.assign(stats, {
      linesCount: lines.length,
      longestLine: Math.max(0, ...lines.map((line) => line.length)),
      rawJsonLinesCount: lines.filter((line) =>
        /(^|[ (])(event|instruction|variable)\(\{"/.test(line)
      ).length,
      json: getSizes(jsonContent),
      eventScript: getSizes(contentWithEventScript),
      jsonEvents: getSizes(findEventsArrays(jsonContent)),
      eventScriptEvents: getSizes(eventsArrays),
    });
    return problems;
  };
  return { check };
};

initializeGDevelopJs({ print: () => {} }).then((gd) => {
  const { check } = makeTools(gd);
  const files = args
    .flatMap(findJsonFiles)
    .filter((_, index) => index % shardsCount === shard - 1);
  const allStats = [];
  let failuresCount = 0;
  for (const file of files) {
    const content = readProjectOrExtension(file);
    if (!content) continue;
    const stats = { file };
    const problems = check(content, stats);
    allStats.push(stats);
    if (problems.length) {
      failuresCount++;
      console.error(`❌ ${file}\n   ${problems.join('\n   ')}`);
    }
  }
  if (statsFile) fs.writeFileSync(statsFile, JSON.stringify(allStats));
  console.log(
    `${allStats.length - failuresCount}/${allStats.length} projects and extensions are the same after being saved with EventScript.`
  );
  process.exit(failuresCount ? 1 : 0);
});
