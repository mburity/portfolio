(() => {
  const switcher = document.getElementById('view-switcher');
  const homeLink = document.getElementById('home-link');
  const projectsLink = document.getElementById('projects-link');
  const gallery = document.getElementById('project-gallery');
  const indexBody = document.getElementById('project-index-body');
  const filter = document.getElementById('showcase-filter');
  const category = document.getElementById('showcase-category');
  const table = indexBody.closest('.project-table-wrapper');
  const emptyMessages = document.querySelectorAll('.showcase-empty');
  const hoverPreview = document.getElementById('project-hover-preview');
  const detailPanel = document.getElementById('project-detail-panel');
  const detailTitle = document.getElementById('project-detail-title');
  const detailMetadata = document.getElementById('project-detail-metadata');
  const detailDescription = document.getElementById('project-detail-description');
  const detailSource = document.getElementById('project-detail-source');
  const detailSourceLabel = document.getElementById('project-detail-source-label');
  const detailGallery = document.getElementById('project-detail-gallery');
  const detailSections = document.getElementById('project-detail-sections');
  const detailImageCredit = document.getElementById('project-detail-image-credit');
  const imageViewer = document.getElementById('project-image-viewer');
  const imageFrame = document.getElementById('project-image-frame');
  const imagePosition = document.getElementById('project-image-position');
  const imageArrows = imageViewer.querySelectorAll('[data-image-step]');
  const detailRow = document.createElement('tr');
  const detailCell = detailRow.insertCell();
  detailRow.className = 'project-detail-row';
  detailCell.colSpan = indexBody.parentElement.tHead.rows[0].cells.length;
  const views = new Map(Array.from(switcher.querySelectorAll('a'), link => [
    link.hash.slice(1),
    { link, panel: document.getElementById(link.getAttribute('aria-controls')) },
  ]));
  const projects = portfolioProjects.filter(project => !project.education && !project.mapOnly);
  const projectForItem = new WeakMap();
  const gridButtons = new Map();
  const copyLink = document.getElementById('project-copy-link');
  let activeView = 'map';
  let projectsView = 'grid';
  let previewProject;
  let detailTrigger;
  let viewerProject;
  let viewerIndex = 0;
  for (const label of portfolioCategories) category.add(new Option(label, label));

  function projectButton(project, container) {
    projectForItem.set(container, project);
    const button = document.createElement('button');
    button.className = 'project-open';
    button.type = 'button';
    button.textContent = project.title;
    button.setAttribute('aria-controls', detailPanel.id);
    button.setAttribute('aria-expanded', 'false');
    container.addEventListener('click', () => openProject(project, button));
    return button;
  }

  function hidePreview() {
    hoverPreview.hidden = true;
  }

  function previewCover(event, project) {
    if (event.pointerType !== 'mouse') return;
    if (previewProject !== project) {
      hoverPreview.replaceChildren(projectCover(project));
      previewProject = project;
    }
    hoverPreview.hidden = false;
    const edge = 12;
    const gap = 18;
    const { offsetWidth: width, offsetHeight: height } = hoverPreview;
    const nearRight = event.clientX + gap + width > window.innerWidth - edge;
    const nearBottom = event.clientY + gap + height > window.innerHeight - edge;
    const x = Math.max(edge, nearRight ? event.clientX - gap - width : event.clientX + gap);
    const y = Math.max(edge, nearBottom ? event.clientY - gap - height : event.clientY + gap);
    hoverPreview.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function projectKind(project) {
    return project.kind ? project.kind[0].toUpperCase() + project.kind.slice(1) : '';
  }

  function placeProjectDetail() {
    const tile = detailTrigger.closest('.project-tile');
    if (!tile) {
      detailTrigger.closest('tr').after(detailRow);
      detailCell.append(detailPanel);
      return;
    }

    const tiles = [...gallery.querySelectorAll('.project-tile:not([hidden])')];
    const columns = getComputedStyle(gallery).gridTemplateColumns.split(' ').length;
    const selected = tiles.indexOf(tile);
    const rowEnd = tiles[Math.min(tiles.length - 1, selected + columns - 1 - selected % columns)];
    if (detailPanel.previousElementSibling === rowEnd) return;
    const focused = detailPanel.contains(document.activeElement) ? document.activeElement : null;
    rowEnd.after(detailPanel);
    focused?.focus({ preventScroll: true });
  }

  function closeProject(restoreFocus = false) {
    if (!detailTrigger) return;
    if (imageViewer.open) imageViewer.close();
    const trigger = detailTrigger;
    detailTrigger = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    if (window.location.hash.startsWith('#project/')) history.replaceState(null, '', `#${activeView}`);
    detailPanel.hidden = true;
    hoverPreview.after(detailPanel);
    detailRow.remove();
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
      trigger.scrollIntoView({ block: 'nearest' });
    }
  }

  function galleryPhoto({ src, alt, width, height }, loading) {
    const image = document.createElement('img');
    image.width = width;
    image.height = height;
    image.alt = alt;
    image.loading = loading;
    image.src = src;
    return image;
  }

  function projectMedia(project) {
    const gallery = project.gallery || [];
    return project.video ? [project.video, ...gallery] : gallery;
  }

  function galleryVideo({ youtubeId, alt }) {
    const content = document.createElement('div');
    content.className = 'project-gallery-video';
    const player = document.createElement('iframe');
    player.src = `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`;
    player.title = alt;
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    const source = document.createElement('a');
    source.href = `https://www.youtube.com/watch?v=${youtubeId}`;
    source.textContent = 'Watch on YouTube';
    content.append(player, source);
    return content;
  }

  function showViewerImage() {
    const media = projectMedia(viewerProject);
    const current = media[viewerIndex];
    const count = media.length || 1;
    const content = current?.youtubeId ? galleryVideo(current)
      : current ? galleryPhoto(current, 'eager') : projectCover(viewerProject);
    imageFrame.replaceChildren(content);
    imagePosition.textContent = `${current?.youtubeId ? 'Video' : 'Image'} ${viewerIndex + 1} of ${count}`;
    for (const arrow of imageArrows) arrow.hidden = count === 1;
  }

  function changeViewerImage(step) {
    const count = projectMedia(viewerProject).length || 1;
    if (count === 1) return;
    viewerIndex = (viewerIndex + step + count) % count;
    showViewerImage();
  }

  function galleryThumbnail(project, index, photo, count) {
    const thumbnail = document.createElement('button');
    thumbnail.className = 'project-thumbnail';
    thumbnail.type = 'button';
    thumbnail.setAttribute('aria-haspopup', 'dialog');
    thumbnail.setAttribute('aria-label', photo?.youtubeId ? 'Play project video' : `Enlarge image ${index + 1} of ${count}`);
    thumbnail.classList.toggle('project-thumbnail-video', Boolean(photo?.youtubeId));
    thumbnail.append(photo ? galleryPhoto(photo, 'lazy') : projectCover(project));
    thumbnail.addEventListener('click', () => {
      viewerProject = project;
      viewerIndex = index;
      showViewerImage();
      imageViewer.showModal();
    });
    return thumbnail;
  }

  // Longer write-up shown under the images, for projects that have one.
  function renderSections(project) {
    const sections = project.sections || [];
    detailSections.hidden = !sections.length;
    detailSections.replaceChildren(...sections.map(({ heading, text = [], list }) => {
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = heading;
      section.append(title);
      for (const paragraphText of text) {
        const paragraph = document.createElement('p');
        paragraph.textContent = paragraphText;
        section.append(paragraph);
      }
      if (list) {
        const items = document.createElement('ol');
        for (const itemText of list) {
          const item = document.createElement('li');
          item.textContent = itemText;
          items.append(item);
        }
        section.append(items);
      }
      return section;
    }));
    if (!project.sectionsNote) return;
    const note = document.createElement('p');
    note.className = 'project-detail-note';
    note.textContent = project.sectionsNote;
    detailSections.append(note);
  }

  function openProject(project, trigger, fromLink = false) {
    hidePreview();
    if (trigger === detailTrigger) {
      closeProject(true);
      return;
    }
    closeProject();
    detailTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    detailTitle.textContent = project.title;
    detailMetadata.replaceChildren();
    for (const [label, value] of [
      ['Category', projectCategories(project).join(' · ')],
      ['Type', projectKind(project)],
      ['Year', project.year],
      ['Location', project.location],
      // The grid leaves coordinates out; the list still shows them.
      ['Coordinates', activeView === 'grid' ? '' : coordinateLabel(project)],
      ['Team', project.team],
    ]) {
      if (!value) continue;
      const entry = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      entry.append(term, description);
      detailMetadata.append(entry);
    }
    detailDescription.replaceChildren(...[project.description, project.detail].filter(Boolean).map(text => {
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      return paragraph;
    }));
    renderSections(project);
    detailSource.hidden = !project.sourceUrl;
    detailSourceLabel.textContent = project.sourceLabel || 'View on Behance';
    if (project.sourceUrl) detailSource.href = project.sourceUrl;
    else detailSource.removeAttribute('href');
    detailImageCredit.hidden = !project.imageCredit;
    detailImageCredit.textContent = project.imageCredit ? `Images courtesy of ${project.imageCredit}` : '';
    const media = projectMedia(project);
    const gallery = media.length ? media : [undefined];
    detailGallery.replaceChildren(...gallery.map((photo, index) => galleryThumbnail(project, index, photo, gallery.length)));
    placeProjectDetail();
    detailPanel.hidden = false;
    detailGallery.scrollLeft = 0;
    history.replaceState(null, '', `#project/${projectSlug(project)}`);
    copyLink.textContent = 'Copy link to this project';
    // Opened from a shared link: move focus without drawing the keyboard outline.
    detailTitle.focus({ preventScroll: true, focusVisible: !fromLink });
    detailPanel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  function renderGrid() {
    for (const project of projects) {
      const tile = document.createElement('article');
      tile.className = 'project-tile';
      tile.dataset.category = project.type;
      tile.setAttribute('aria-label', project.title);
      const caption = document.createElement('p');
      caption.className = 'project-caption';
      for (const label of [projectCategories(project).join(' · '), project.location]) {
        if (!label) continue;
        const item = document.createElement('span');
        item.textContent = label;
        caption.append(item);
      }
      const button = projectButton(project, tile);
      gridButtons.set(projectSlug(project), { project, button });
      tile.append(projectCover(project), button, caption);
      gallery.append(tile);
    }
  }

  function coordinateLabel(project) {
    const { latitude, longitude } = project;
    if (project.showCoordinates === false || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
    const northSouth = latitude < 0 ? 'S' : 'N';
    const eastWest = longitude < 0 ? 'W' : 'E';
    return `${Math.abs(latitude).toFixed(2)}° ${northSouth}, ${Math.abs(longitude).toFixed(2)}° ${eastWest}`;
  }

  function renderList() {
    const columns = [...indexBody.parentElement.tHead.rows[0].cells].slice(1);
    for (const project of projects) {
      const row = document.createElement('tr');
      row.setAttribute('role', 'row');
      row.dataset.category = project.type;
      const title = document.createElement('th');
      title.scope = 'row';
      title.append(projectButton(project, row));
      row.append(title);
      const fields = [projectCategories(project).join(' · '), projectKind(project), project.location, coordinateLabel(project)];
      for (const [index, value] of fields.entries()) {
        const cell = document.createElement('td');
        cell.setAttribute('role', 'cell');
        const label = document.createElement('span');
        label.className = 'mobile-column-label';
        label.textContent = columns[index].textContent;
        label.setAttribute('aria-hidden', 'true');
        cell.textContent = value || '—';
        cell.prepend(label);
        row.append(cell);
      }
      row.addEventListener('pointerenter', event => previewCover(event, project));
      row.addEventListener('pointermove', event => previewCover(event, project));
      row.addEventListener('pointerleave', hidePreview);
      indexBody.append(row);
    }
  }

  function applyCategory() {
    hidePreview();
    const selected = category.value;
    const matches = project => !selected || projectCategories(project).includes(selected);
    const empty = !projects.some(matches);
    for (const item of [...gallery.querySelectorAll('[data-category]'), ...indexBody.querySelectorAll('[data-category]')]) {
      item.hidden = !matches(projectForItem.get(item));
    }
    gallery.hidden = empty;
    table.hidden = empty;
    for (const message of emptyMessages) message.hidden = !empty;
  }

  function showView(name) {
    const changed = activeView !== name;
    const moveFocus = changed && views.get(activeView).panel.contains(document.activeElement);
    if (changed) closeProject();
    if (name === 'grid' && !gallery.hasChildNodes()) renderGrid();
    if (name === 'list' && !indexBody.hasChildNodes()) renderList();
    filter.hidden = name === 'map';
    applyCategory();

    for (const [key, { link, panel }] of views) {
      const selected = name === key;
      panel.hidden = !selected;
      if (selected) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    if (name === 'map') {
      homeLink.setAttribute('aria-current', 'page');
      projectsLink.removeAttribute('aria-current');
    } else {
      projectsView = name;
      projectsLink.setAttribute('aria-current', 'page');
      homeLink.removeAttribute('aria-current');
    }
    projectsLink.href = `#${projectsView}`;
    activeView = name;
    if (moveFocus) views.get(name).link.focus({ preventScroll: true });
    if (changed) window.scrollTo(0, 0);
  }

  function syncView() {
    const hash = window.location.hash.slice(1);
    if (hash === 'main') return;
    if (hash.startsWith('project/')) {
      showView('grid');
      const match = gridButtons.get(hash.slice('project/'.length));
      if (!match) { closeProject(); history.replaceState(null, '', '#grid'); return; }
      if (category.value) { category.value = ''; applyCategory(); }
      if (detailTrigger !== match.button) requestAnimationFrame(() => openProject(match.project, match.button, true));
      return;
    }
    closeProject();
    showView(views.has(hash) ? hash : 'map');
  }

  switcher.hidden = false;
  detailPanel.querySelectorAll('.project-detail-close').forEach(button => {
    button.addEventListener('click', () => closeProject(true));
  });
  for (const arrow of imageArrows) {
    arrow.addEventListener('click', () => changeViewerImage(Number(arrow.dataset.imageStep)));
  }
  imageViewer.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    changeViewerImage(event.key === 'ArrowLeft' ? -1 : 1);
  });
  imageViewer.addEventListener('close', () => {
    if (!imageViewer.open) {
      imageFrame.replaceChildren();
      viewerProject = undefined;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !detailTrigger || imageViewer.open || event.defaultPrevented) return;
    event.preventDefault();
    closeProject(true);
  });
  window.addEventListener('scroll', hidePreview, { passive: true });
  window.addEventListener('resize', () => {
    if (detailTrigger && activeView === 'grid') placeProjectDetail();
  });
  category.addEventListener('change', () => {
    closeProject();
    applyCategory();
  });
  // The clean address of the open project, e.g. .../projects/the-green-link/
  function shareLink() {
    const hash = window.location.hash.slice(1);
    if (!hash.startsWith('project/')) return window.location.href;
    return new URL(`projects/${hash.slice('project/'.length)}/`, window.location.href).href;
  }

  copyLink.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareLink());
      copyLink.textContent = 'Link copied';
    } catch (error) {
      copyLink.textContent = shareLink();
    }
  });
  window.addEventListener('hashchange', syncView);
  syncView();
})();
