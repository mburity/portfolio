(() => {
  const stage = document.getElementById('globe-stage');
  const viewer = stage.closest('.viewer');
  const canvas = document.getElementById('globe-canvas');
  const context = canvas.getContext('2d');
  const markerLayer = document.getElementById('markers');
  const card = document.getElementById('project-card');
  const cardCover = document.getElementById('card-cover');
  const cardTitle = document.getElementById('project-title');
  const cardLocation = document.getElementById('project-location');
  const cardDescription = document.getElementById('project-description');
  const cardDetails = cardLocation.parentElement;
  const closeButton = document.getElementById('close-card');
  const projectLink = document.getElementById('project-link');
  const cardSource = document.getElementById('project-card-source');
  const cardFooter = document.getElementById('card-footer');
  const categoryPanel = document.getElementById('category-panel');
  const categoryList = document.getElementById('category-list');
  const markerFilters = document.getElementById('marker-filters');
  const categoryStatus = document.getElementById('category-status');
  const referenceZoom = 0.7;
  const defaultView = { latitude: 17, longitude: -23, zoom: 1.05 };
  const view = { ...defaultView };
  const cursorTilt = { latitude: 0, longitude: 0 };
  const targetTilt = { ...cursorTilt };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touchPointer = window.matchMedia('(pointer: coarse)');
  const compactLayout = window.matchMedia('(max-width: 760px)');
  const minZoom = referenceZoom * 0.65;
  const radians = Math.PI / 180;
  const dotShades = ['#858585', '#636363', '#454545', '#292929', '#141414'];
  const pointers = new Map();
  const clusterButtons = new Map();
  let width = 0;
  let height = 0;
  let baseRadius = 0;
  let radius = 0;
  let frame = 0;
  let lastTiltFrame;
  let settlingTilt = false;
  let previewTimer;
  let activeMarker;
  let pinnedMarker;
  let selectedFilter;
  let expandedCluster;
  let cameraMove;
  let dragged = false;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function wrapLongitude(longitude) {
    return ((longitude + 180) % 360 + 360) % 360 - 180;
  }

  function globePoint(latitude, longitude) {
    const height = latitude * radians;
    const angle = longitude * radians;
    const ring = Math.cos(height);
    return [ring * Math.sin(angle), Math.sin(height), ring * Math.cos(angle)];
  }

  function dotOffset(seed) {
    const value = Math.sin(seed) * 43758.5453;
    return value - Math.floor(value) - 0.5;
  }

  const land = globeLandRows.flatMap(([latitude, columns, runs], rowIndex) => {
    const row = [];
    // Slightly vary the polar samples so closely spaced dots don't form rings.
    const polarOffset = columns > 1 ? clamp((Math.abs(latitude) - 68) / 14, 0, 1) * 0.7 : 0;
    for (let run = 0; run < runs.length; run += 2) {
      for (let column = runs[run]; column < runs[run + 1]; column++) {
        const seed = rowIndex * 419 + column;
        const sampleLatitude = latitude + polarOffset * dotOffset(seed + 1);
        const longitude = (column + 0.5 + polarOffset * dotOffset(seed + 1.5)) * 360 / columns - 180;
        row.push(globePoint(sampleLatitude, longitude));
      }
    }
    return row;
  });

  const grid = [];
  for (let latitude = -60; latitude <= 60; latitude += 30) {
    const parallel = [];
    for (let longitude = -180; longitude <= 180; longitude += 3) parallel.push(globePoint(latitude, longitude));
    grid.push(parallel);
  }
  for (let longitude = -180; longitude < 180; longitude += 30) {
    const meridian = [];
    for (let latitude = -81; latitude <= 81; latitude += 3) meridian.push(globePoint(latitude, longitude));
    grid.push(meridian);
  }

  function createSymbol(kind) {
    const symbol = document.createElement('span');
    symbol.className = 'marker-symbol';
    symbol.dataset.kind = kind;
    symbol.setAttribute('aria-hidden', 'true');
    return symbol;
  }

  const markers = portfolioProjects.flatMap(project =>
    project.places ? project.places.map(place => ({ ...project, ...place })) : [project]
  ).filter(project =>
    Number.isFinite(project.latitude) && Number.isFinite(project.longitude)
  ).map((project, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marker';
    button.setAttribute('aria-label', project.places ? `${project.title}, ${project.location}` : project.title);
    button.setAttribute('aria-controls', card.id);
    button.setAttribute('aria-pressed', 'false');
    button.hidden = true;
    button.append(createSymbol(project.kind));
    markerLayer.append(button);

    const marker = { index, button, project, point: globePoint(project.latitude, project.longitude), visible: false, x: 0, y: 0 };
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && !pointers.size) Object.assign(targetTilt, cursorTilt);
      if (event.pointerType !== 'touch') preview(marker);
    });
    button.addEventListener('pointerleave', () => {
      if (!button.matches(':focus-visible')) dismissPreview(marker);
    });
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) preview(marker);
    });
    button.addEventListener('blur', () => dismissPreview(marker));
    button.addEventListener('click', event => activateMarker(marker, !event.detail));
    return marker;
  });

  function createCluster(members) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marker cluster-marker';
    button.setAttribute('aria-controls', card.id);
    button.setAttribute('aria-label', `${members.length} nearby locations`);
    const count = document.createElement('span');
    count.className = 'cluster-count';
    count.textContent = members.length;
    count.setAttribute('aria-hidden', 'true');
    button.append(count);
    markerLayer.append(button);
    const cluster = { button, members, visible: false, x: 0, y: 0 };
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') Object.assign(targetTilt, cursorTilt);
    });
    button.addEventListener('click', event => activateCluster(cluster, !event.detail));
    return cluster;
  }

  const filters = [
    ...portfolioCategories.map(label => ({ field: 'type', value: label, label })),
    { field: 'kind', value: 'academic', label: 'Academic' },
    { field: 'kind', value: 'professional', label: 'Professional' },
    { field: 'kind', value: 'competition', label: 'Competition' },
    { field: 'kind', value: 'research', label: 'Research' },
  ];
  for (const filter of filters) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'category-option';
    const isMarkerFilter = filter.field === 'kind';
    if (isMarkerFilter) button.append(createSymbol(filter.value));
    button.append(filter.label);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-controls', stage.id);
    button.addEventListener('click', () => selectFilter(filter));
    (isMarkerFilter ? markerFilters : categoryList).append(button);
    filter.button = button;
  }
  categoryPanel.hidden = false;

  function formatCoordinate(value, positive, negative) {
    return `${Math.abs(value).toFixed(2)}° ${value < 0 ? negative : positive}`;
  }

  function showCard(marker) {
    const { project } = marker;
    if (activeMarker !== marker) {
      if (project.mapOnly) cardCover.replaceChildren();
      else cardCover.replaceChildren(projectCover(project, 'eager'));
    }
    card.classList.toggle('is-map-note', Boolean(project.mapOnly));
    cardCover.hidden = Boolean(project.mapOnly);
    cardCover.classList.toggle('is-logo', Boolean(project.imageIsLogo));
    cardTitle.textContent = project.title;
    cardLocation.textContent = project.location;
    const type = document.getElementById('project-type');
    type.textContent = project.mapOnly ? '' : projectCategories(project).join(' · ');
    type.hidden = Boolean(project.mapOnly);
    cardDescription.textContent = project.description || '';
    const coordinates = document.getElementById('project-coordinates');
    coordinates.hidden = project.showCoordinates === false;
    coordinates.textContent = coordinates.hidden ? '' : `${formatCoordinate(project.latitude, 'N', 'S')} / ${formatCoordinate(project.longitude, 'E', 'W')}`;
    const isEducation = project.education;
    projectLink.hidden = Boolean(project.mapOnly);
    projectLink.href = isEducation ? 'about.html' : `#project/${projectSlug(project)}`;
    projectLink.textContent = isEducation ? 'Go to About' : 'Go to Projects';
    cardSource.hidden = !project.sourceUrl;
    if (project.sourceUrl) {
      cardSource.href = project.sourceUrl;
      cardSource.textContent = project.sourceLabel || 'View on Behance';
    } else {
      cardSource.removeAttribute('href');
      cardSource.textContent = '';
    }
    cardFooter.hidden = projectLink.hidden && cardSource.hidden && coordinates.hidden;
    openCard(marker);
  }

  function fitCardDetails() {
    if (card.hidden || !activeMarker) return;
    card.classList.remove('is-tight');
    cardDescription.hidden = !cardDescription.textContent;
    cardDetails.classList.toggle('is-location-only', cardDescription.hidden);

    if (!cardDescription.hidden &&
        Math.max(cardLocation.offsetHeight, cardDescription.offsetHeight) > cardDetails.clientHeight) {
      cardDescription.hidden = true;
      cardDetails.classList.add('is-location-only');
    }

    if (cardLocation.offsetHeight > cardDetails.clientHeight) card.classList.add('is-tight');
  }

  function openCard(item) {
    activeMarker = item;
    closeButton.hidden = !pinnedMarker;
    card.classList.toggle('is-pinned', Boolean(pinnedMarker));
    if (compactLayout.matches && pinnedMarker) stage.style.setProperty('--pinned-stage-height', `${height}px`);
    card.hidden = false;
    fitCardDetails();
    positionCard();
  }

  function pinCard(item) {
    window.clearTimeout(previewTimer);
    pinnedMarker?.button.setAttribute('aria-pressed', 'false');
    pinnedMarker = item;
    item.button.setAttribute('aria-pressed', 'true');
  }

  function activateMarker(marker, keyboard) {
    centerOn(marker);
    if (pinnedMarker === marker) {
      dismissCard();
      return;
    }
    pinCard(marker);
    showCard(marker);
    if (keyboard) (projectLink.hidden ? closeButton : projectLink).focus({ preventScroll: true });
  }

  function preview(marker) {
    if (pinnedMarker || pointers.size || cameraMove) return;
    window.clearTimeout(previewTimer);
    showCard(marker);
  }

  function dismissPreview(marker) {
    if (pinnedMarker || activeMarker !== marker) return;
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(dismissCard, 250);
  }

  function dismissCard() {
    window.clearTimeout(previewTimer);
    if (card.contains(document.activeElement)) {
      const anchor = cardAnchor();
      const focusTarget = anchor ? anchor.button : stage;
      focusTarget.focus({ preventScroll: true });
    }
    pinnedMarker?.button.setAttribute('aria-pressed', 'false');
    if (pinnedMarker && expandedCluster) requestRender();
    activeMarker = undefined;
    pinnedMarker = undefined;
    card.hidden = true;
    stage.style.removeProperty('--pinned-stage-height');
  }

  function cardAnchor() {
    if (activeMarker?.visible) return activeMarker;
    if (activeMarker?.cluster?.visible) return activeMarker.cluster;
    return undefined;
  }

  function positionCard() {
    if (!activeMarker) return;
    if (compactLayout.matches && pinnedMarker) {
      card.style.removeProperty('left');
      card.style.removeProperty('top');
      return;
    }
    const margin = 8;
    const right = Math.max(margin, width - card.offsetWidth - margin);
    const bottom = Math.max(margin, height - card.offsetHeight - margin);
    let x = right;
    let y = margin;

    if (width < 550) {
      x = (width - card.offsetWidth) / 2;
      y = bottom;
    } else {
      const anchor = cardAnchor();
      const gap = markerSpacing() / 2 + 5;
      if (anchor) {
        const beside = anchor.x + gap;
        x = beside <= right ? beside : anchor.x - gap - card.offsetWidth;
        y = anchor.y - Math.min(120, card.offsetHeight * 0.4);
      }
    }
    card.style.left = `${clamp(x, margin, right)}px`;
    card.style.top = `${clamp(y, margin, bottom)}px`;
  }

  function createProjection(latitude, longitude, scale) {
    const yaw = longitude * radians;
    const pitch = clamp(latitude, -90, 90) * radians;
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const cx = width / 2;
    const cy = height / 2;
    return ([x, y, z]) => {
      const front = x * sinYaw + z * cosYaw;
      return [
        cx + (x * cosYaw - z * sinYaw) * scale,
        cy - (y * cosPitch - front * sinPitch) * scale,
        y * sinPitch + front * cosPitch,
      ];
    };
  }

  function drawSphere() {
    const x = width / 2;
    const y = height / 2;
    const surface = context.createRadialGradient(x - radius * 0.31, y - radius * 0.34, 0, x, y, radius * 1.03);
    surface.addColorStop(0, '#fff');
    surface.addColorStop(0.72, '#f9f9f9');
    surface.addColorStop(1, '#e3e3e3');

    context.beginPath();
    context.arc(x, y, radius * 1.045, 0, Math.PI * 2);
    context.strokeStyle = '#eee';
    context.lineWidth = 1;
    context.stroke();

    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = surface;
    context.fill();
    context.strokeStyle = '#dedede';
    context.stroke();
  }

  function drawGrid(project) {
    context.beginPath();
    for (const line of grid) {
      let onFront = false;
      for (const point of line) {
        const [x, y, depth] = project(point);
        if (depth > 0.015) {
          if (onFront) context.lineTo(x, y);
          else context.moveTo(x, y);
        }
        onFront = depth > 0.015;
      }
    }
    context.lineWidth = 0.65;
    context.strokeStyle = '#00000012';
    context.stroke();
  }

  function projectLand(project) {
    const front = dotShades.map(() => new Path2D());
    const rear = new Path2D();
    const startingSize = Math.max(0.66, baseRadius * referenceZoom * 0.004);
    const size = clamp(startingSize * dotGrowth(view.zoom), 0.55, 2.5);
    for (const point of land) {
      const [x, y, depth] = project(point);
      if (x < -size || x > width + size || y < -size || y > height + size) continue;
      const shade = Math.min(front.length - 1, Math.floor(Math.abs(depth) * front.length));
      const path = depth >= 0 ? front[shade] : rear;
      const dot = size * (0.55 + 0.45 * Math.abs(depth)) * (depth >= 0 ? 1 : 0.86);
      path.moveTo(x + dot, y);
      path.arc(x, y, dot, 0, Math.PI * 2);
    }
    return { front, rear };
  }

  function matchesFilter(marker) {
    if (!selectedFilter) return true;
    if (selectedFilter.field === 'type') return projectCategories(marker.project).includes(selectedFilter.value);
    return marker.project.kind === selectedFilter.value;
  }

  function dotGrowth(zoom) {
    return (zoom / referenceZoom) ** 0.6;
  }

  function markerScale(zoom) {
    return clamp(dotGrowth(zoom), 0.85, 2);
  }

  function clusterScale(zoom) {
    return Math.min(markerScale(zoom), 1.35);
  }

  function markerSpacing(zoom = view.zoom) {
    const minimum = touchPointer.matches ? 44 : 36;
    return Math.ceil(Math.max(minimum, 22 * markerScale(zoom) + 6, 28 * clusterScale(zoom) + 6));
  }

  function groupByScreenSpace(positions) {
    const groups = [];
    const spacing = markerSpacing();
    const overlaps = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < spacing;

    for (const position of positions) {
      const group = { x: position.x, y: position.y, positions: [position] };
      // Recheck earlier groups after merging because the displayed center moves.
      for (let i = 0; i < groups.length;) {
        const other = groups[i];
        const membersOverlap = group.positions.some(a => other.positions.some(b => overlaps(a, b)));
        if (!overlaps(group, other) && !membersOverlap) {
          i++;
          continue;
        }
        const total = group.positions.length + other.positions.length;
        group.x = (group.x * group.positions.length + other.x * other.positions.length) / total;
        group.y = (group.y * group.positions.length + other.y * other.positions.length) / total;
        group.positions.push(...other.positions);
        groups.splice(i, 1);
        i = 0;
      }
      groups.push(group);
    }
    return groups;
  }

  function placeMarker(marker, { x, y }) {
    marker.visible = true;
    marker.x = x;
    marker.y = y;
    marker.button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  function placeExpandedMarkers(positions, center, spacing) {
    const points = [...positions].sort((a, b) => a.marker.index - b.marker.index);
    const step = 2 * Math.PI / points.length;
    const spread = spacing / (2 * Math.sin(step / 2));
    const margin = spread + spacing / 2;
    const offsets = points.map((_, index) => {
      const angle = index * step - Math.PI / 2;
      return { x: Math.cos(angle) * spread, y: Math.sin(angle) * spread };
    });
    const pinnedIndex = points.findIndex(point => point.marker === pinnedMarker);
    const origin = pinnedIndex < 0 ? center : {
      x: points[pinnedIndex].x - offsets[pinnedIndex].x,
      y: points[pinnedIndex].y - offsets[pinnedIndex].y,
    };
    const centerX = clamp(origin.x, Math.min(margin, width / 2), Math.max(width - margin, width / 2));
    const centerY = clamp(origin.y, Math.min(margin, height / 2), Math.max(height - margin, height / 2));
    for (const [index, point] of points.entries()) {
      placeMarker(point.marker, { x: centerX + offsets[index].x, y: centerY + offsets[index].y });
    }
  }

  function renderMarkers(project) {
    const spacing = markerSpacing();
    markerLayer.style.setProperty('--marker-scale', markerScale(view.zoom));
    markerLayer.style.setProperty('--cluster-scale', clusterScale(view.zoom));
    markerLayer.style.setProperty('--marker-hit-size', `${spacing}px`);
    const positions = [];
    for (const marker of markers) {
      marker.visible = false;
      marker.cluster = undefined;
      marker.button.classList.toggle('is-dimmed', !matchesFilter(marker));
      const [x, y, depth] = project(marker.point);
      if (depth > 0.035 && x >= 12 && x <= width - 12 && y >= 12 && y <= height - 12) positions.push({ x, y, marker });
    }

    const present = new Set();
    const splitReady = expandedCluster && view.zoom >= expandedCluster.zoom - 0.001;
    for (const group of groupByScreenSpace(positions)) {
      const matches = group.positions.filter(position => matchesFilter(position.marker));
      // Give matching markers the available space in a mixed cluster.
      const displayed = matches.length ? matches : group.positions;
      if (displayed.length === 1) {
        placeMarker(displayed[0].marker, displayed[0]);
        continue;
      }
      const center = displayed.length === group.positions.length ? group : {
        x: displayed.reduce((sum, position) => sum + position.x, 0) / displayed.length,
        y: displayed.reduce((sum, position) => sum + position.y, 0) / displayed.length,
      };
      if (splitReady && displayed.filter(({ marker }) => expandedCluster.members.has(marker)).length > 1) {
        placeExpandedMarkers(displayed, center, spacing + 4);
        continue;
      }
      const members = displayed.map(position => position.marker).sort((a, b) => a.index - b.index);
      const key = members.map(marker => marker.index).join(',');
      if (!clusterButtons.has(key)) clusterButtons.set(key, createCluster(members));
      const cluster = clusterButtons.get(key);
      cluster.button.classList.toggle('is-dimmed', !members.some(matchesFilter));
      placeMarker(cluster, center);
      for (const member of members) member.cluster = cluster;
      present.add(key);
    }

    for (const marker of markers) {
      if (!marker.visible && marker.button === document.activeElement) stage.focus({ preventScroll: true });
      marker.button.hidden = !marker.visible;
    }
    for (const [key, cluster] of clusterButtons) {
      if (present.has(key)) continue;
      cluster.visible = false;
      if (cluster.button === document.activeElement) stage.focus({ preventScroll: true });
      cluster.button.remove();
      clusterButtons.delete(key);
    }
    if (!cameraMove && expandedCluster?.focus?.visible) {
      if (document.activeElement === stage || document.activeElement === expandedCluster.trigger) {
        expandedCluster.focus.button.focus({ preventScroll: true });
      }
      expandedCluster.focus = undefined;
    }
  }

  function render(now) {
    frame = 0;
    if (!width || !height) return;
    const tilting = advanceTilt(now);
    const panning = advanceCamera(now);
    radius = baseRadius * view.zoom;
    const project = createProjection(view.latitude + cursorTilt.latitude, view.longitude + cursorTilt.longitude, radius);
    const { front, rear } = projectLand(project);
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#bcbcbc';
    context.fill(rear);
    context.save();
    context.globalAlpha = 0.2;
    drawSphere();
    drawGrid(project);
    context.restore();
    front.forEach((path, index) => {
      context.fillStyle = dotShades[index];
      context.fill(path);
    });

    renderMarkers(project);
    if (activeMarker && !activeMarker.visible && !pinnedMarker) dismissCard();
    positionCard();
    if (tilting || panning) requestRender();
  }

  function requestRender() {
    if (!frame) frame = window.requestAnimationFrame(render);
  }

  function advanceTilt(now) {
    const frameInterval = 1000 / 60;
    const elapsed = lastTiltFrame === undefined ? frameInterval : now - lastTiltFrame;
    const easing = 1 - 0.82 ** (elapsed / frameInterval);
    let moving = false;
    for (const axis of ['latitude', 'longitude']) {
      const remaining = targetTilt[axis] - cursorTilt[axis];
      if (Math.abs(remaining) < 0.035 || reducedMotion.matches) {
        cursorTilt[axis] = targetTilt[axis];
      } else {
        cursorTilt[axis] += remaining * easing;
        moving = true;
      }
    }
    lastTiltFrame = moving ? now : undefined;
    if (!moving && settlingTilt) keepOrientation();
    return moving;
  }

  function stagePoint(event) {
    const { left, top } = stage.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  function clearTilt() {
    lastTiltFrame = undefined;
    settlingTilt = false;
    targetTilt.latitude = 0;
    targetTilt.longitude = 0;
    Object.assign(cursorTilt, targetTilt);
  }

  function keepOrientation() {
    view.latitude = clamp(view.latitude + cursorTilt.latitude, -90, 90);
    view.longitude = wrapLongitude(view.longitude + cursorTilt.longitude);
    clearTilt();
  }

  function settleTilt() {
    if (settlingTilt) return;
    settlingTilt = cursorTilt.latitude !== targetTilt.latitude || cursorTilt.longitude !== targetTilt.longitude;
    if (settlingTilt) requestRender();
    else keepOrientation();
  }

  function followCursor(event) {
    if (event.pointerType !== 'mouse' || event.buttons || cameraMove) return;
    if (pinnedMarker) return;
    if (event.target.closest('.marker, .project-card')) {
      Object.assign(targetTilt, cursorTilt);
      return;
    }

    const { x, y } = stagePoint(event);
    const dx = x - width / 2;
    const dy = y - height / 2;
    if (reducedMotion.matches || !radius) {
      keepOrientation();
      return;
    }
    if (Math.hypot(dx, dy) > radius) {
      settleTilt();
      return;
    }
    if (settlingTilt) keepOrientation();
    targetTilt.latitude = dy / radius * 6;
    targetTilt.longitude = -dx / radius * 9;
    requestRender();
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    card.style.setProperty('--globe-card-room', `${Math.max(0, height - 16)}px`);
    baseRadius = Math.min(viewer.clientWidth * 0.466, width * 0.466 / defaultView.zoom, height * 0.454, 393);
    const scale = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    requestRender();
  }

  function rotate(latitude, longitude) {
    cameraMove = undefined;
    expandedCluster = undefined;
    view.latitude = clamp(view.latitude + latitude, -90, 90);
    view.longitude = wrapLongitude(view.longitude + longitude);
    requestRender();
  }

  function zoom(factor) {
    cameraMove = undefined;
    view.zoom = clamp(view.zoom * factor, minZoom, zoomLimit());
    if (expandedCluster && view.zoom < expandedCluster.zoom - 0.001) expandedCluster = undefined;
    requestRender();
  }

  function zoomLimit() {
    return Math.max(2.65, 1360 / Math.max(baseRadius, 1));
  }

  function reset() {
    cameraMove = undefined;
    expandedCluster = undefined;
    Object.assign(view, defaultView);
    clearTilt();
    requestRender();
  }

  function advanceCamera(now) {
    if (!cameraMove) return false;
    const { from, to, yaw, start } = cameraMove;
    const fraction = clamp((now - start) / 480, 0, 1);
    if (fraction === 1 || reducedMotion.matches) {
      Object.assign(view, to);
      cameraMove = undefined;
      return false;
    }
    const ease = fraction * fraction * (3 - 2 * fraction);
    view.latitude = from.latitude + (to.latitude - from.latitude) * ease;
    view.longitude = from.longitude + yaw * ease;
    view.zoom = from.zoom + (to.zoom - from.zoom) * ease;
    return true;
  }

  function moveCamera(to) {
    keepOrientation();
    const yaw = wrapLongitude(to.longitude - view.longitude);
    const willMove = to.latitude !== view.latitude || yaw !== 0 || to.zoom !== view.zoom;
    cameraMove = willMove ? { from: { ...view }, to, yaw, start: performance.now() } : undefined;
    requestRender();
  }

  function centerOn(marker) {
    const { latitude, longitude } = marker.project;
    moveCamera({ latitude: clamp(latitude, -90, 90), longitude, zoom: view.zoom });
  }

  function cameraForPoint([x, y, z], zoomLevel) {
    return {
      latitude: clamp(Math.atan2(y, Math.hypot(x, z)) / radians, -90, 90),
      longitude: Math.atan2(x, z) / radians,
      zoom: zoomLevel,
    };
  }

  function activateCluster(cluster, keyboard) {
    dismissCard();
    expandedCluster = undefined;
    const center = cluster.members.reduce(([x, y, z], { point }) => [x + point[0], y + point[1], z + point[2]], [0, 0, 0]);
    const destination = cameraForPoint(center, view.zoom);
    const project = createProjection(destination.latitude, destination.longitude, baseRadius);
    const positions = cluster.members.map(marker => project(marker.point));
    let nearestGap = Infinity;
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        nearestGap = Math.min(nearestGap, Math.hypot(positions[i][0] - positions[j][0], positions[i][1] - positions[j][1]));
      }
    }
    const limit = zoomLimit();
    if (nearestGap * limit < markerSpacing(limit) + 2) {
      destination.zoom = nearestGap < 0.001 ? view.zoom : limit;
      expandedCluster = {
        members: new Set(cluster.members),
        zoom: destination.zoom,
        trigger: cluster.button,
        focus: keyboard ? cluster.members[0] : undefined,
      };
      moveCamera(destination);
      return;
    }

    // The markers also grow with zoom, so find the first level with enough room.
    let lower = Math.min(limit, view.zoom * 1.12);
    let upper = limit;
    for (let step = 0; step < 14; step++) {
      const level = (lower + upper) / 2;
      if (nearestGap * level >= markerSpacing(level) + 2) upper = level;
      else lower = level;
    }
    destination.zoom = upper;
    moveCamera(destination);
  }

  function focusMatches(matches) {
    const points = matches.map(marker => marker.point);
    const maxZoom = Math.min(defaultView.zoom * 1.6, zoomLimit());
    let destination;
    let mostVisible = -1;
    let bestDepth = -Infinity;

    function consider(center) {
      if (Math.hypot(...center) < 1e-8) return;
      const camera = cameraForPoint(center, maxZoom);
      const project = createProjection(camera.latitude, camera.longitude, baseRadius);
      const positions = points.map(project);
      const visible = positions.filter(([, , depth]) => depth > 0.035);
      const shallowest = Math.min(...positions.map(([, , depth]) => depth));
      if (visible.length < mostVisible || (visible.length === mostVisible && shallowest <= bestDepth)) return;
      mostVisible = visible.length;
      bestDepth = shallowest;
      const padding = markerSpacing(maxZoom);
      for (const [x, y] of visible) {
        camera.zoom = Math.min(camera.zoom,
          (width / 2 - padding) / (Math.abs(x - width / 2) || 1),
          (height / 2 - padding) / (Math.abs(y - height / 2) || 1));
      }
      camera.zoom = Math.max(minZoom, camera.zoom);
      destination = camera;
    }

    // A smallest spherical cap is bounded by one, two, or three of the points.
    for (let i = 0; i < points.length; i++) {
      const [ax, ay, az] = points[i];
      consider(points[i]);
      for (let j = i + 1; j < points.length; j++) {
        const [bx, by, bz] = points[j];
        consider([ax + bx, ay + by, az + bz]);
        const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
        for (let k = j + 1; k < points.length; k++) {
          const [cx, cy, cz] = points[k];
          const [vx, vy, vz] = [cx - ax, cy - ay, cz - az];
          const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
          consider(normal);
          consider(normal.map(value => -value));
        }
      }
    }

    moveCamera(destination);
  }

  function selectFilter(filter) {
    expandedCluster = undefined;
    selectedFilter = selectedFilter === filter ? undefined : filter;
    const matches = markers.filter(matchesFilter);
    for (const option of filters) option.button.setAttribute('aria-pressed', String(option === selectedFilter));
    categoryStatus.classList.toggle('visually-hidden', matches.length > 0);
    categoryStatus.textContent = matches.length ? `${matches.length} ${matches.length === 1 ? 'marker matches' : 'markers match'} ${selectedFilter?.label || 'the full map'}.` : 'No matching markers yet.';
    if (!selectedFilter) {
      keepOrientation();
      moveCamera({ ...view, zoom: defaultView.zoom });
    } else if (matches.length) {
      dismissCard();
      focusMatches(matches);
      if (compactLayout.matches) stage.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    } else {
      cameraMove = undefined;
      requestRender();
    }
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button, .project-card') || pointers.size >= 2) return;
    if (!pointers.size) {
      dragged = false;
      cameraMove = undefined;
      keepOrientation();
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 2) {
      dragged = true;
      if (!pinnedMarker) dismissCard();
    }
  });

  stage.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) {
      if (!pointers.size) followCursor(event);
      return;
    }

    const { clientX: x, clientY: y } = event;
    if (pointers.size === 2) {
      const other = Array.from(pointers.values()).find(item => item !== pointer);
      const before = Math.hypot(pointer.x - other.x, pointer.y - other.y);
      const after = Math.hypot(x - other.x, y - other.y);
      if (before > 4 && after > 4) zoom((after / before) ** 1.14);
    } else {
      if (!dragged && Math.hypot(x - pointer.startX, y - pointer.startY) < 4) return;
      if (!dragged && !pinnedMarker) dismissCard();
      dragged = true;
      stage.classList.add('is-dragging');
      const degreesPerPixel = 69 / Math.max(radius, 1);
      rotate((y - pointer.y) * degreesPerPixel, (pointer.x - x) * degreesPerPixel);
    }
    pointer.x = x;
    pointer.y = y;
  });

  function finishPointer(event) {
    if (!pointers.delete(event.pointerId) || pointers.size) return;
    stage.classList.remove('is-dragging');
    if (event.type === 'pointerup' && !dragged) dismissCard();
  }

  stage.addEventListener('pointerup', finishPointer);
  stage.addEventListener('pointercancel', finishPointer);
  stage.addEventListener('lostpointercapture', finishPointer);
  stage.addEventListener('pointerleave', settleTilt);
  stage.addEventListener('wheel', event => {
    if (event.target.closest('.project-card')) return;
    const { x, y } = stagePoint(event);
    if (Math.hypot(x - width / 2, y - height / 2) > radius) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    zoom(Math.exp(-clamp(delta, -250, 250) * 0.0021));
  }, { passive: false });

  const keyboardControls = {
    ArrowUp: () => rotate(12, 0),
    ArrowDown: () => rotate(-12, 0),
    ArrowLeft: () => rotate(0, -12),
    ArrowRight: () => rotate(0, 12),
    '+': () => zoom(1.27),
    '=': () => zoom(1.27),
    '-': () => zoom(1 / 1.27),
    Home: reset,
  };
  stage.addEventListener('keydown', event => {
    if (event.target !== stage || !Object.hasOwn(keyboardControls, event.key)) return;
    event.preventDefault();
    keyboardControls[event.key]();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && activeMarker && !viewer.hidden) {
      event.preventDefault();
      dismissCard();
    }
  });

  card.addEventListener('pointerenter', () => window.clearTimeout(previewTimer));
  card.addEventListener('pointerleave', () => dismissPreview(activeMarker));
  closeButton.addEventListener('click', dismissCard);
  reducedMotion.addEventListener('change', keepOrientation);
  touchPointer.addEventListener('change', requestRender);
  new ResizeObserver(resize).observe(stage);
  new ResizeObserver(fitCardDetails).observe(card);
  document.fonts.addEventListener('loadingdone', fitCardDetails);
  resize();
})();
