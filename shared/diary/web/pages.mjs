import { readFile } from 'node:fs/promises';
import { brand } from '../../../platform/brand.mjs';
import { nameMaxLength } from '../contract.mjs';

function render(template, values) {
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Missing template value: ' + key);
    return values[key];
  });
}

export function diaryPage({ path, title, heading = title, api, sections, week }) {
  return {
    path,
    title,
    async renderPage({ navigation }) {
      const [template, ...blocks] = await Promise.all([
        readFile(new URL('index.html', import.meta.url), 'utf8'),
        ...sections.map(async ({ editor, stats, values }) => ({
          stats: await readFile(stats, 'utf8'),
          editor: render(await readFile(editor, 'utf8'), { ...values, nameMaxLength }),
        })),
      ]);
      return render(template, {
        brand, title, heading, navigation, api,
        weekKind: week.kind,
        weekUnit: week.unit,
        weekLabel: week.label,
        weekCountKind: week.count?.kind ?? '',
        weekCountLabel: week.count?.label ?? '',
        stats: blocks.map(({ stats }) => stats).join('\n'),
        entries: blocks.map(({ editor }) => editor).join('\n'),
      });
    },
  };
}
