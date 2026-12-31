/** Télécharger un tracé de la marque en SVG : le composant doit être en `still` (positions en attributs) */
export function downloadSvg(svg: SVGSVGElement | null | undefined, name: string): void {
  if (!svg) return;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('color', getComputedStyle(svg).color);
  for (const node of [copy, ...copy.querySelectorAll('*')])
    for (const { name: attribute } of [...node.attributes])
      if (attribute === 'class' || attribute === 'style' || attribute.startsWith('data-v-'))
        node.removeAttribute(attribute);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([copy.outerHTML], { type: 'image/svg+xml' }));
  link.download = `${name}.svg`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
