// @ts-check
// ADR 0001: each module owns its tables, and no query names another
// module's. This rule checks the table names Kysely queries are built from.
// Raw sql`...` isn't checked: keep table names out of it.

/** Each table's owner, as the Go migrations' comments name it. */
const OWNERS = {
  accounts: 'auth',
  profiles: 'user',
  profile_avatars: 'user',
  exercises: 'exercise',
  exercise_media: 'exercise',
  programs: 'program',
  program_weeks: 'program',
  routines: 'program',
  exercise_slots: 'program',
  workout_sessions: 'workout',
  session_exercises: 'workout',
  session_sets: 'workout',
  posts: 'feed',
  post_photos: 'feed',
};

/** Kysely methods whose first argument names a table, as "table" or "table as alias". */
const TABLE_METHODS = new Set([
  'selectFrom',
  'insertInto',
  'replaceInto',
  'updateTable',
  'deleteFrom',
  'mergeInto',
  'innerJoin',
  'leftJoin',
  'rightJoin',
  'fullJoin',
  'innerJoinLateral',
  'leftJoinLateral',
]);

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: "A module's queries name only the tables it owns (ADR 0001)." },
    schema: [],
  },
  create(context) {
    const module = /(?:^|\/)src\/([^/]+)\//.exec(context.filename.replaceAll('\\', '/'))?.[1];
    if (!module) return {};
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return;
        if (!TABLE_METHODS.has(callee.property.name)) return;
        const [first] = node.arguments;
        if (!first || first.type !== 'Literal' || typeof first.value !== 'string') return;

        const table = first.value.split(/\s+as\s+/)[0].trim();
        const owner = Object.hasOwn(OWNERS, table) ? OWNERS[/** @type {keyof typeof OWNERS} */ (table)] : undefined;
        if (!owner) {
          context.report({
            node: first,
            message: `Table "${table}" has no owner: add it to OWNERS in eslint-rules/own-tables.js.`,
          });
        } else if (owner !== module) {
          context.report({
            node: first,
            message: `"${table}" belongs to the ${owner} module (ADR 0001): reach it through a provider ${owner} exports.`,
          });
        }
      },
    };
  },
};

module.exports = { rule, OWNERS };
