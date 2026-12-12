// @flow

// The version of the features of the engine and its built-in extensions that
// the AI can use, sent with every request to the AI. The prompts describe
// what GDevelop master has: generation-api hides from an editor what was added
// after its version.
// Bump it in the change adding an action, a condition, an expression, a
// property or a default behavior to a built-in extension, and list the
// feature at the bumped value in `scripts/llm-files/gdevelop-features-versions.json`
// of GDevelop-ai-prompts (its CI fails if a feature is missing there).
export const GDEVELOP_FEATURES_VERSION: number = 1;
