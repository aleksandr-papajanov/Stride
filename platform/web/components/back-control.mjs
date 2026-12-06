import { renderTemplate } from '../assets.mjs';

export function renderBackControl(label, { href, binding, action }) {
  const tag = href ? 'a' : 'button';
  const attributes = href
    ? 'href="' + href + '" :href="' + binding + '"'
    : 'type="button" @click="' + action + '"';
  return renderTemplate(
    '<{{tag}} class="text-button back-control" {{attributes}}><span aria-hidden="true">←</span> {{label}}</{{tag}}>',
    { tag, attributes, label },
  );
}
