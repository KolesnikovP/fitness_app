// @ts-check
// ADR 0001: each module owns its tables, and no query names another
// module's. This rule checks the table names Kysely queries are built from.
// Only string literals are checked, not raw sql`...` or a computed name:
// write table names as literals in Kysely calls. A name the file defines with
// with() or withRecursive() is a common table expression, not a table.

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
  'crossJoin',
  'innerJoinLateral',
  'leftJoinLateral',
  'crossJoinLateral',
]);

/**
 * Methods that name tables only when chained on a query (an update's from,
 * a delete's using), not on Buffer.from or Array.from.
 */
const CHAINED_TABLE_METHODS = new Set(['from', 'using']);

/** Methods whose first argument names a common table expression, as "name" or "name(columns)". */
const CTE_METHODS = new Set(['with', 'withRecursive', 'withMaterialized', 'withNotMaterialized']);

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: "A module's queries name only the tables it owns (ADR 0001)." },
    schema: [],
  },
  create(context) {
    const fileModule = /(?:^|\/)src\/([^/]+)\//.exec(context.filename.replaceAll('\\', '/'))?.[1];
    if (!fileModule) return {};

    /** Names the file's with() calls define. */
    const cteNames = new Set();
    /** Table-naming arguments, checked once every with() in the file is known. */
    /** @type {import('estree').Node[]} */
    const named = [];

    /** @param {import('estree').Node} node */
    const check = (node) => {
      if (node.type === 'ArrayExpression') {
        for (const element of node.elements) if (element) check(element);
        return;
      }
      if (node.type !== 'Literal' || typeof node.value !== 'string') return;

      const table = node.value.split(/\s+as\s+/)[0].trim();
      if (cteNames.has(table)) return;
      const owner = Object.hasOwn(OWNERS, table) ? OWNERS[/** @type {keyof typeof OWNERS} */ (table)] : undefined;
      if (!owner) {
        context.report({
          node,
          message: `Table "${table}" has no owner: add it to OWNERS in eslint-rules/own-tables.js.`,
        });
      } else if (owner !== fileModule) {
        context.report({
          node,
          message: `"${table}" belongs to the ${owner} module (ADR 0001): reach it through a provider ${owner} exports.`,
        });
      }
    };

    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return;
        const method = callee.property.name;
        const first = node.arguments[0];
        if (CTE_METHODS.has(method) && first?.type === 'Literal' && typeof first.value === 'string') {
          cteNames.add(first.value.split('(')[0].trim());
        }
        const namesTable =
          TABLE_METHODS.has(method) || (CHAINED_TABLE_METHODS.has(method) && callee.object.type === 'CallExpression');
        if (namesTable && first) named.push(first);
      },
      'Program:exit'() {
        for (const node of named) check(node);
      },
    };
  },
};

module.exports = { rule, OWNERS };
