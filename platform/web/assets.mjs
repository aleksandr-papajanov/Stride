export function renderTemplate(template, values) {
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Missing template value: ' + key);
    return values[key];
  });
}

export async function buildPageAssets(pages) {
  const [layout, confirmDialog] = await Promise.all(['document.html', 'components/confirm-dialog.html']
    .map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
  const sections = pages.filter(({ section }) => !section);
  const assets = {};
  for (const page of pages) {
    const section = page.section ?? page.path;
    const navigation = sections.map(({ path, title, icon }) =>
      navLink(path, title, page.path === path ? 'page' : section === path ? 'location' : '', icon)
    ).join('');
    const parent = sections.find(({ path }) => path === section);
    const children = pages.filter((item) => item.section === section && item.inSubmenu);
    const links = children.length ? [{ path: section, title: parent.submenuTitle ?? parent.title }, ...children] : [];
    const submenu = links.length
      ? '<nav class="subnav" aria-label="' + parent.title + ' — submenu">' +
        links.map(({ path, title }) => navLink(path, title, page.path === path ? 'page' : '')).join('') + '</nav>'
      : '';
    const body = renderTemplate(layout, { brand, title: page.title, navigation, submenu, confirmDialog, body: await page.renderPage() });
    const asset = { type: 'text/html; charset=utf-8', body };
    assets[page.path] = asset;
    if (page.path !== '/') assets[page.path + '/'] = asset;
  }
  return assets;
}
import { readFile } from 'node:fs/promises';
import { brand } from '../brand.mjs';


function navLink(path, title, current, icon) {
  const active = current ? ' aria-current="' + current + '"' : '';
  if (!icon) return '<a href="' + path + '"' + active + '>' + title + '</a>';

  return '<a class="primary-nav-icon-link" href="' + path + '" aria-label="' + title + '" title="' + title + '"' + active + '>' +
    '<span class="material-symbol" aria-hidden="true">' + icon + '</span>' +
    '<span class="primary-nav-label">' + title + '</span></a>';
}
