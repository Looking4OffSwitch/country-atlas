const worldView = [0, 10, 1000, 505];
const mapRatios = { 1: 380, 2: 410, 3: 570, 4: 290, 5: 200, 6: 510, 7: 290, 8: 415,
  9: 560, 10: 270, 11: 475, 12: 330, 13: 345, 14: 495, 15: 455, 16: 345,
  17: 410, 18: 350, 19: 425, 20: 595, 21: 500, 22: 435, 23: 360 };

let atlas;

export function installAtlas(data) {
  atlas = data;
  const defs = Object.entries(atlas.maps).map(([mode, map]) =>
    `<path id="${mode}-grid" d="${map.grid}"/>${map.shapes.map(([id, , path]) =>
      `<path id="geo-${mode}-${id}" d="${path ?? ''}" vector-effect="non-scaling-stroke"/>`).join('')}`).join('');
  document.body.insertAdjacentHTML('afterbegin',
    `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" class="map-definitions" aria-hidden="true"><defs>${defs}</defs></svg>`);
}

function currentView(mode, day, code, miniature) {
  if (code) {
    const feature = countryFeature(mode, code);
    if (feature?.[3]) {
      const width = Object.hasOwn(mapRatios, day) ? Math.min(130, mapRatios[day]) : 145;
      const [x, y] = feature[4];
      return [x - width / 2, y - width / 4, width, width / 2];
    }
  }
  const center = atlas.maps[mode].centers[day];
  if (!center) return [...worldView];
  const [x, y] = center;
  const width = mapRatios[day];
  const height = width * (miniature ? 0.71 : 0.53);
  return [x - width / 2, y - height / 2, width, height];
}

function countryFeature(mode, code) {
  return atlas.maps[mode].shapes.find(([, country, , , center]) => country === code && center);
}

function frameLabels(view, anchors, regional) {
  if (!anchors.length) return view;
  const [x, y, width, height] = view;
  const xs = anchors.map(([anchorX]) => anchorX);
  const ys = anchors.map(([, anchorY]) => anchorY);
  const [west, east] = [Math.min(...xs), Math.max(...xs)];
  const [north, south] = [Math.min(...ys), Math.max(...ys)];
  const ratio = height / width;
  const minimumWidth = regional ? Math.min(width, 170) : width;
  const fittedWidth = Math.max(minimumWidth, (east - west) / .74, (south - north) / (.74 * ratio));
  const fittedHeight = fittedWidth * ratio;
  const fittedX = Math.min(west - fittedWidth * .13, Math.max(x + (width - fittedWidth) / 2, east - fittedWidth * .87));
  const fittedY = Math.min(north - fittedHeight * .13, Math.max(y + (height - fittedHeight) / 2, south - fittedHeight * .87));
  return [fittedX, fittedY, fittedWidth, fittedHeight];
}

const labelDirections = [
  [0, -1], [0, 1], [1, 0], [-1, 0], [.5, -1], [-.5, -1], [.5, 1], [-.5, 1],
  [1, -1], [-1, -1], [1, 1], [-1, 1],
];
const svgNamespace = 'http://www.w3.org/2000/svg';

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function anchorOnLand(shape, [x, y]) {
  if (shape.isPointInFill(new DOMPoint(x, y))) return [x, y];
  for (const radius of [1, 2, 4, 8]) {
    const point = labelDirections.map(([dx, dy]) => [x + dx * radius, y + dy * radius])
      .find(([cx, cy]) => shape.isPointInFill(new DOMPoint(cx, cy)));
    if (point) return point;
  }
  return [x, y];
}

function sizeLabel(text, name, compact) {
  const split = compact && name.length > 22 ? name.lastIndexOf(' ', Math.ceil(name.length / 2)) : -1;
  const rows = split > 0 ? [name.slice(0, split), name.slice(split + 1)] : [name];
  if (text.childElementCount !== rows.length) {
    text.replaceChildren(...rows.map((row, index) => {
      const line = document.createElementNS(svgNamespace, 'tspan');
      line.textContent = index === 0 && rows.length > 1 ? row + ' ' : row;
      return line;
    }));
  }
  const lines = Array.from(text.children);
  const fontSize = Number.parseFloat(getComputedStyle(text).fontSize);
  return { lines, lineHeight: fontSize * 1.15, halfWidth: Math.max(...lines.map(line => line.getComputedTextLength())) / 2 + 6,
    halfHeight: fontSize * .575 * lines.length + 3 };
}

function makeLabels(svg, mode, codes, highlight) {
  const layer = document.createElementNS(svgNamespace, 'g');
  layer.classList.add('map-annotations');
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<g/><g class="map-labels"/>';
  const [connectors, names] = layer.children;
  const sortedCodes = [...codes].sort((a, b) =>
    Number(b === highlight) - Number(a === highlight) || atlas.countries[b].name.length - atlas.countries[a].name.length);
  const labels = [];
  for (const code of sortedCodes) {
    const feature = countryFeature(mode, code);
    if (!feature) continue;
    const [id, , , pin, center] = feature;
    const group = document.createElementNS(svgNamespace, 'g');
    group.classList.toggle('map-label-emphasis', code === highlight);
    group.innerHTML = '<rect class="map-label-background" rx="4"/><text/>';
    const [background, text] = group.children;
    const connector = document.createElementNS(svgNamespace, 'g');
    connector.innerHTML = '<g class="map-label-leader"><path class="map-label-leader-edge"/><path/></g><circle r="2.5"/>';
    const [leader, dot] = connector.children;
    const shape = document.getElementById(`geo-${mode}-${id}`);
    const anchor = pin ?? (shape ? anchorOnLand(shape, center) : center);
    // Paint all connectors below all label backgrounds, even when callouts cross.
    connectors.append(connector);
    names.append(group);
    labels.push({ group, connector, leader, dot, background, text, name: atlas.countries[code].name, anchor, shape, pin });
  }
  svg.append(layer);
  return { layer, labels };
}

function placeLabels({ layer, labels }, box, rect, controls, scale) {
  // Position labels in screen pixels so the type stays readable as the map zooms.
  const offsetX = (rect.width - box[2] * scale) / 2;
  const offsetY = (rect.height - box[3] * scale) / 2;
  layer.setAttribute('transform', `translate(${box[0] - offsetX / scale} ${box[1] - offsetY / scale}) scale(${1 / scale})`);
  const occupied = controls.map(control => {
    const bounds = control.getBoundingClientRect();
    return { left: bounds.left - rect.left - 3, right: bounds.right - rect.left + 3,
      top: bounds.top - rect.top - 3, bottom: bounds.bottom - rect.top + 3 };
  });
  const positioned = labels.map(label => {
    const [x, y] = label.anchor;
    return { ...label, x: (x - box[0]) * scale + offsetX, y: (y - box[1]) * scale + offsetY,
      ...sizeLabel(label.text, label.name, rect.width < 360) };
  });

  for (const { group, connector, leader, dot, background, lines, lineHeight, anchor, shape, pin, x, y, halfWidth, halfHeight } of positioned) {
    const boundsAt = ([cx, cy], padding = 0) => ({ left: cx - halfWidth - padding, right: cx + halfWidth + padding,
      top: cy - halfHeight - padding, bottom: cy + halfHeight + padding });
    const anchors = positioned.filter(label => label.group !== group);
    const clear = point => {
      const bounds = boundsAt(point, 2);
      return bounds.left >= 4 && bounds.right <= rect.width - 4 &&
        bounds.top >= 4 && bounds.bottom <= rect.height - 4 &&
        occupied.every(other => !overlaps(bounds, other)) &&
        anchors.every(other => !overlaps(bounds, boundsAtAnchor(other)));
    };
    group.setAttribute('opacity', '0');
    connector.setAttribute('visibility', 'hidden');
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) continue;

    const [mapX, mapY] = anchor;
    const fitsCountry = !pin && shape &&
      [-halfWidth, halfWidth].every(dx => [-halfHeight, halfHeight].every(dy =>
        shape.isPointInFill(new DOMPoint(mapX + dx / scale, mapY + dy / scale))));
    // Use an in-country label when it fits, or try nearby callout positions.
    const candidates = [7, 15, 26, 40, 57, 78, 100, 125].flatMap(gap =>
      labelDirections.map(([dx, dy]) => [x + dx * (halfWidth + gap), y + dy * (halfHeight + gap)]));
    const position = fitsCountry && clear([x, y]) ? [x, y] : candidates.find(clear) ??
      candidates.map(([cx, cy]) => [
        Math.max(halfWidth + 6, Math.min(rect.width - halfWidth - 6, cx)),
        Math.max(halfHeight + 6, Math.min(rect.height - halfHeight - 6, cy)),
      ]).find(clear);
    if (!position) continue;

    const [cx, cy] = position;
    for (const [index, line] of lines.entries()) {
      line.setAttribute('x', cx);
      line.setAttribute('y', cy + (index - (lines.length - 1) / 2) * lineHeight);
    }
    background.setAttribute('x', cx - halfWidth);
    background.setAttribute('y', cy - halfHeight);
    background.setAttribute('width', halfWidth * 2);
    background.setAttribute('height', halfHeight * 2);
    const distance = Math.max(Math.abs(cx - x) / halfWidth, Math.abs(cy - y) / halfHeight);
    if (distance) {
      connector.setAttribute('visibility', 'visible');
      const endX = cx + (x - cx) / distance;
      const endY = cy + (y - cy) / distance;
      for (const path of leader.children) path.setAttribute('d', `M ${x} ${y} L ${endX} ${endY}`);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
    }
    group.setAttribute('opacity', '1');
    occupied.push(boundsAt(position));
  }
}

function boundsAtAnchor({ x, y }) {
  return { left: x - 4, right: x + 4, top: y - 4, bottom: y + 4 };
}

function geoMarkup(mode, { targets = [], markers = true, revealed = '', picked = '', missed = '', emphasize = '', interactive = false } = {}) {
  const targetCodes = new Set(targets);
  const { shapes } = atlas.maps[mode];
  const classFor = code => [
    targetCodes.has(code) && 'map-target',
    code && code === revealed && 'map-revealed',
    code && code === picked && 'map-picked',
    code && code === missed && 'map-missed',
    code && code === emphasize && 'map-emphasis',
    interactive && code && 'map-clickable',
  ].filter(Boolean).join(' ');
  const dataFor = code => code ? `data-code="${code}"` : '';
  const polygons = shapes.map(([id, code]) =>
    `<use href="#geo-${mode}-${id}" class="land ${classFor(code)}" ${dataFor(code)}/>`).join('');
  const pins = markers ? shapes.filter(([, , , marker]) => marker).map(([, code, , [x, y]]) =>
    `<g class="map-pin ${classFor(code)}" ${dataFor(code)} transform="translate(${x} ${y})">
       <circle class="pin-hit" r="10"/>
       <circle class="pin-ring" r="6"/>
       <circle class="pin-dot" r="5"/>
     </g>`).join('') : '';
  return `<use class="map-grid" href="#${mode}-grid"/><g class="map-land">${polygons}</g><g class="map-pins">${pins}</g>`;
}

export function decorativeMap(lesson, hero = false) {
  const mode = !hero && lesson.region === 'Oceania' ? 'pacific' : 'world';
  const view = hero ? [0, 16, 1000, 465] : currentView(mode, lesson.day, '', true);
  const targets = lesson.codes.length ? lesson.codes : [];
  return `<svg aria-hidden="true" class="${hero ? 'hero-map' : 'mini-map'}" viewBox="${view.join(' ')}">
    ${geoMarkup(mode, { targets, markers: false })}
  </svg>`;
}

export function mountMap(svg, { day, mode, highlight, reveal, miss, targets, labelCodes = [], focusCountry = highlight, onPick, onModeChange }) {
  let mapMode = mode ?? (day === 22 || day === 23 ? 'pacific' : 'world');
  const initialView = () => {
    const view = currentView(mapMode, day, focusCountry);
    const focused = focusCountry && countryFeature(mapMode, focusCountry)?.[3];
    if (focused) return view;
    const anchors = labelCodes.map(code => countryFeature(mapMode, code)?.[4]).filter(Boolean);
    return frameLabels(view, anchors, labelCodes.length > 1);
  };
  let viewport = initialView();
  let box = [...viewport];
  let labelLayer;
  let picked = '';
  let drag;
  let blockClick = false;
  const stage = svg.closest('.map-stage');
  const labelObstacles = Array.from(stage.querySelectorAll('.map-credit'));

  const render = () => {
    svg.setAttribute('viewBox', box.join(' '));
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / box[2], rect.height / box[3]);
    if (!scale) return;
    for (const dot of svg.querySelectorAll('.pin-dot')) dot.setAttribute('r', 3.2 / scale);
    for (const ring of svg.querySelectorAll('.pin-ring')) ring.setAttribute('r', 6.5 / scale);
    for (const hit of svg.querySelectorAll('.pin-hit')) hit.setAttribute('r', 7 / scale);
    if (labelLayer) placeLabels(labelLayer, box, rect, labelObstacles, scale);
  };
  const move = (x, y) => {
    box[0] = Math.max(-box[2] * .42, Math.min(1000 - box[2] * .58, box[0] + x));
    box[1] = Math.max(-box[3] * .42, Math.min(520 - box[3] * .58, box[1] + y));
    render();
  };
  const scaleAround = (factor, x = .5, y = .5) => {
    const width = Math.max(13, Math.min(box[2] * factor, 1150));
    const height = box[3] * width / box[2];
    box = [box[0] + (box[2] - width) * x, box[1] + (box[3] - height) * y, width, height];
    move(0, 0);
  };
  const viewButtons = stage.querySelectorAll('[data-map-view]');
  const showProjection = () => {
    svg.innerHTML = geoMarkup(mapMode, {
      targets, revealed: reveal, missed: miss, picked, emphasize: highlight, interactive: Boolean(onPick),
    });
    if (labelCodes.length) labelLayer = makeLabels(svg, mapMode, labelCodes, highlight);
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', button.dataset.mapView === mapMode);
    }
    render();
  };
  for (const button of viewButtons) {
    button.onclick = () => {
      const nextMode = button.dataset.mapView;
      if (nextMode === mapMode) return;
      mapMode = nextMode;
      viewport = initialView();
      box = [...viewport];
      showProjection();
      onModeChange(mapMode);
    };
  }
  stage.querySelector('[data-map="plus"]').onclick = () => scaleAround(.68);
  stage.querySelector('[data-map="minus"]').onclick = () => scaleAround(1.48);
  stage.querySelector('[data-map="reset"]').onclick = () => {
    box = [...viewport];
    render();
  };
  const panToggle = stage.querySelector('[data-map="pan"]');
  panToggle.onclick = () => {
    const panningEnabled = stage.classList.toggle('is-pannable');
    panToggle.setAttribute('aria-pressed', panningEnabled);
  };
  svg.addEventListener('wheel', event => {
    if (document.activeElement !== svg || event.ctrlKey || event.metaKey || !event.deltaY) return;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;

    event.preventDefault();
    const unit = [1, 16, svg.clientHeight][event.deltaMode] ?? 1;
    const step = Math.max(-.6, Math.min(.6, event.deltaY * unit * .002));
    const pointer = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    scaleAround(Math.exp(step), (pointer.x - box[0]) / box[2], (pointer.y - box[1]) / box[3]);
  }, { passive: false });

  svg.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    blockClick = false;
    if (event.pointerType === 'touch' && !stage.classList.contains('is-pannable')) return;
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY };
  });
  svg.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (!blockClick && Math.hypot(drag.startX - event.clientX, drag.startY - event.clientY) < 5) return;
    if (!blockClick) {
      blockClick = true;
      svg.setPointerCapture(event.pointerId);
      svg.classList.add('panning');
    }
    const scale = 1 / (svg.getScreenCTM()?.a || 1);
    move((drag.x - event.clientX) * scale, (drag.y - event.clientY) * scale);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  const endDrag = event => {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    svg.classList.remove('panning');
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('lostpointercapture', event => {
    if (event.target === svg) endDrag(event);
  });
  svg.addEventListener('click', event => {
    if (blockClick) {
      blockClick = false;
      return;
    }
    const code = event.target.closest('[data-code]')?.dataset.code;
    if (code) onPick?.(code);
  });
  svg.addEventListener('keydown', event => {
    const step = box[2] / 12;
    const keys = {
      ArrowLeft: () => move(-step, 0), ArrowRight: () => move(step, 0),
      ArrowUp: () => move(0, -step), ArrowDown: () => move(0, step),
      '+': () => scaleAround(.68), '=': () => scaleAround(.68), '-': () => scaleAround(1.48),
      Enter: onPick && (() => {
        const rect = svg.getBoundingClientRect();
        const code = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          ?.closest('[data-code]')?.dataset.code;
        if (code) onPick?.(code);
      }),
    };
    if (keys[event.key]) {
      event.preventDefault();
      keys[event.key]();
    }
  });
  const resize = new ResizeObserver(() => {
    if (svg.isConnected) render();
    else resize.disconnect();
  });
  resize.observe(svg);
  showProjection();
  if (labelLayer) document.fonts.ready.then(() => {
    if (svg.isConnected) render();
  });

  return code => {
    picked = code;
    for (const node of svg.querySelectorAll('[data-code]')) {
      node.classList.toggle('map-picked', node.dataset.code === code);
    }
  };
}
