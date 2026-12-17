export function saveBlob(blob, filename) {
  if (!blob) throw Error('Export unavailable');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function mapPng(container, caption, style, globe) {
  const { left, top, width, height } = container.getBoundingClientRect();
  const scale = Math.max(2, Math.ceil(900 / width));
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  const imagery = style === 'Hybrid' || style === 'Satellite';
  const footer = imagery ? 154 : 126;
  canvas.height = height * scale + footer;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0c2c3d';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.scale(scale, scale);
  c.beginPath();
  c.rect(0, 0, width, height);
  c.clip();
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left - left, r.top - top, r.width, r.height];
  };
  if (globe) {
    const { capture } = globe;
    for (const layer of capture()) c.drawImage(layer, 0, 0, width, height);
  } else {
    const layers = [...container.querySelectorAll('.leaflet-tile-pane .leaflet-layer')];
    layers.sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
    for (const layer of layers) {
      c.globalAlpha = Number(getComputedStyle(layer).opacity);
      for (const tile of layer.querySelectorAll('.leaflet-tile')) {
        if (!tile.classList.contains('leaflet-tile-loaded'))
          throw Error('Wait for the map to load and try again.');
        c.drawImage(tile, ...rect(tile));
      }
    }
    c.globalAlpha = 1;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const label of container.querySelectorAll('.atlas-label')) {
      const [x, y, w, h] = rect(label),
        style = getComputedStyle(label);
      c.fillStyle = style.color;
      c.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      c.shadowColor = '#031124';
      c.shadowBlur = 5;
      c.fillText(label.textContent, x + w / 2, y + h / 2);
    }
    c.shadowBlur = 0;
    const pin = container.querySelector('.point-pin');
    if (pin && getComputedStyle(pin).visibility !== 'hidden') {
      const [x, y, w, h] = rect(pin);
      c.beginPath();
      c.arc(x + w / 2, y + h / 2, 6, 0, 2 * Math.PI);
      c.fillStyle = '#ffad59';
      c.fill();
      c.strokeStyle = '#fff1d7';
      c.lineWidth = 2;
      c.stroke();
    }
    const overlay = container.querySelector('.exploration');
    if (overlay) c.drawImage(overlay, 0, 0, width, height);
  }
  c.restore();
  const y = canvas.height - footer;
  c.fillStyle = '#081b28';
  c.fillRect(0, y, canvas.width, footer);
  c.font = '600 26px system-ui';
  c.fillStyle = 'white';
  const view = globe
    ? (globe.terrain ? 'Globe · ' + globe.exaggeration + '× relief' : 'Globe') + '  /  '
    : '';
  c.fillText('Abyss  /  ' + view + style + '  /  ' + caption, 22, y + 40, canvas.width - 44);
  c.fillStyle = '#c8e6eb';
  c.font = '18px system-ui';
  c.fillText(
    'NOAA ETOPO5 · Natural Earth · ' + (globe ? 'Three.js' : 'Leaflet') + ' · For exploration only',
    22,
    y + 75,
    canvas.width - 44,
  );
  c.fillText(
    'IHO-IOC GEBCO Gazetteer of Undersea Feature Names, www.gebco.net',
    22,
    y + 103,
    canvas.width - 44,
  );
  if (imagery)
    c.fillText(
      'NASA Earth Observatory · Blue Marble · August 2004 composite',
      22,
      y + 131,
      canvas.width - 44,
    );
  saveBlob(
    await new Promise((resolve) => canvas.toBlob(resolve)),
    globe ? 'abyss-globe.png' : 'abyss-map.png',
  );
}
