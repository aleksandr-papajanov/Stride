export async function buildPageAssets(pages) {
  const assets = {};
  for (const page of pages) {
    const navigation = pages.map(({ path, title }) =>
      '<a href="' + path + '"' + (page.path === path ? ' aria-current="page"' : '') + '>' + title + '</a>'
    ).join('');
    const body = await page.renderPage({ navigation });
    const asset = { type: 'text/html; charset=utf-8', body };
    assets[page.path] = asset;
    if (page.path !== '/') assets[page.path + '/'] = asset;
  }
  return assets;
}
