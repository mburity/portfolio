function mapCover(project) {
  const canvas = document.createElement('canvas');
  canvas.className = 'project-cover';
  canvas.width = 640;
  canvas.height = 384;
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  const margin = 20;
  const latitudeScale = canvas.height / 42;
  const longitudeScale = latitudeScale * Math.max(0.5, Math.cos(project.latitude * Math.PI / 180));
  const projectY = latitude => centerY - (latitude - project.latitude) * latitudeScale;
  const projectX = longitude => centerX + (((longitude - project.longitude + 540) % 360) - 180) * longitudeScale;

  context.fillStyle = '#f1f1f1';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (!Number.isFinite(project.latitude) || !Number.isFinite(project.longitude)) return canvas;
  context.save();
  context.beginPath();
  context.rect(margin, margin, canvas.width - margin * 2, canvas.height - margin * 2);
  context.clip();

  context.beginPath();
  for (let latitude = -90; latitude <= 90; latitude += 10) {
    const y = projectY(latitude);
    context.moveTo(margin, y);
    context.lineTo(canvas.width - margin, y);
  }
  for (let longitude = -180; longitude < 180; longitude += 10) {
    const x = projectX(longitude);
    context.moveTo(x, margin);
    context.lineTo(x, canvas.height - margin);
  }
  context.strokeStyle = '#d9d9d9';
  context.stroke();

  const land = new Path2D();
  const dot = 1.4;
  for (const [latitude, columns, runs] of globeLandRows) {
    const y = projectY(latitude);
    if (y < margin || y > canvas.height - margin) continue;
    for (let run = 0; run < runs.length; run += 2) {
      for (let column = runs[run]; column < runs[run + 1]; column++) {
        const x = projectX((column + 0.5) * 360 / columns - 180);
        if (x < margin || x > canvas.width - margin) continue;
        land.moveTo(x + dot, y);
        land.arc(x, y, dot, 0, Math.PI * 2);
      }
    }
  }
  context.fillStyle = '#5c5c5c';
  context.fill(land);
  context.restore();

  context.strokeStyle = '#d5d5d5';
  context.strokeRect(margin, margin, canvas.width - margin * 2, canvas.height - margin * 2);
  context.beginPath();
  context.arc(centerX, centerY, 10, 0, Math.PI * 2);
  context.fillStyle = '#fff';
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = '#111';
  context.stroke();
  context.beginPath();
  context.arc(centerX, centerY, 3, 0, Math.PI * 2);
  context.fillStyle = '#111';
  context.fill();
  return canvas;
}

function projectCover(project, loading = 'lazy') {
  if (!project.image) return mapCover(project);
  const image = document.createElement('img');
  image.className = 'project-cover';
  image.alt = project.imageAlt || '';
  image.loading = loading;
  image.addEventListener('error', () => image.replaceWith(mapCover(project)), { once: true });
  image.src = project.image;
  return image;
}
