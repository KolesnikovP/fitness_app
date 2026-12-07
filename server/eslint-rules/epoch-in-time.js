// @ts-check
// A time column becomes a number only through src/platform/http/time.ts
// (epochMicros, epochMillis and their nullable forms), so every module reads
// times at the precision Go did. This rule finds extract(epoch ...) and
// date_part('epoch', ...) in a string or template anywhere else.

const EXTRACT_EPOCH = /extract\s*\(\s*'?epoch\b|date_part\s*\(\s*'epoch'/i;

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Turn a time into a number only through src/platform/http/time.ts.' },
    schema: [],
  },
  create(context) {
    /** @param {import('estree').Node} node */
    const report = (node) =>
      context.report({
        node,
        message:
          'Read a time as a number with epochMicros or epochMillis, or their nullable forms (src/platform/http/time.ts), not extract(epoch ...) or date_part.',
      });
    return {
      TemplateElement(node) {
        if (EXTRACT_EPOCH.test(node.value.raw)) report(node);
      },
      Literal(node) {
        if (typeof node.value === 'string' && EXTRACT_EPOCH.test(node.value)) report(node);
      },
    };
  },
};

module.exports = { rule };
