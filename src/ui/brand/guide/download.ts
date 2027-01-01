/** Download a brand drawing as SVG: the component must be `still` (positions as attributes) */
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
