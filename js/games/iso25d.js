/**
 * Shared 2.5D Tabletop Studio Geometry, Orbit Projection & Toy-Shading Toolkit
 * Matches Mini Trap Game's visual DNA:
 * - Unified top-left studio key light & warm pastel photography tabletop mat
 * - Full 360-degree arbitrary-yaw 3D prism renderer (`drawIsoBox3D`) with automatic
 *   back-face culling, dynamic directional lighting, and 2D convex-hull hit-picking
 * - True oblique 3/4 extrusion for arenas, teeth, walls, and chunky wooden toys
 * - Accurate 2D polygon hit-testing for 3D clickable faces
 */

/**
 * Ray-casting point-in-polygon check for pixel-accurate 2.5D face picking.
 */
export function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Andrew's Monotone Chain 2D Convex Hull for exact 3D box hit-polygon at any rotation yaw.
 */
export function convexHull2D(points) {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Subtle cohesive 2.5D Toybox Studio Tabletop Backdrop (horizon spotlight + perspective mat).
 * Shifts gently with `camX`, `camY` desktop pointer parallax so every game sits on a real stage.
 */
export function drawTabletopStudio(ctx, w, h, { camX = 0, camY = 0, accent = 'rose', horizonRatio = 0.62 } = {}) {
  const palettes = {
    rose: { glow: 'rgba(255, 255, 255, 0.72)', matTop: 'rgba(251, 207, 226, 0.22)', matBot: 'rgba(244, 143, 184, 0.14)', line: 'rgba(236, 75, 142, 0.08)' },
    ocean: { glow: 'rgba(255, 255, 255, 0.75)', matTop: 'rgba(186, 230, 253, 0.26)', matBot: 'rgba(56, 189, 248, 0.12)', line: 'rgba(2, 132, 199, 0.08)' },
    mint: { glow: 'rgba(255, 255, 255, 0.72)', matTop: 'rgba(167, 243, 208, 0.24)', matBot: 'rgba(16, 185, 129, 0.10)', line: 'rgba(5, 150, 105, 0.08)' },
    wood: { glow: 'rgba(255, 251, 245, 0.76)', matTop: 'rgba(246, 211, 168, 0.24)', matBot: 'rgba(214, 159, 100, 0.13)', line: 'rgba(143, 91, 40, 0.08)' },
  };
  const pal = palettes[accent] || palettes.rose;
  const hy = h * horizonRatio + camY * 5;
  const spotX = w * 0.42 - camX * 26;
  const spotY = h * 0.24 - camY * 14;

  // Soft studio key-light vignette
  const spot = ctx.createRadialGradient(spotX, spotY, 16, w * 0.5, h * 0.45, Math.max(w, h) * 0.66);
  spot.addColorStop(0, pal.glow);
  spot.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 18);
  ctx.fill();

  // Perspective tabletop plane below horizon
  const matGrad = ctx.createLinearGradient(0, hy, 0, h);
  matGrad.addColorStop(0, pal.matTop);
  matGrad.addColorStop(1, pal.matBot);
  ctx.fillStyle = matGrad;
  ctx.beginPath();
  ctx.roundRect(6, hy, w - 12, h - hy - 6, 16);
  ctx.fill();

  // Subtle receding tabletop rim line
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(22, hy + 1);
  ctx.lineTo(w - 22, hy + 1);
  ctx.stroke();
}

/**
 * Soft grounded tabletop studio shadow (dual-layer ambient occlusion + directional key shadow).
 */
export function drawStudioShadow(ctx, x, y, rx, ry, alpha = 0.18) {
  ctx.save();
  ctx.fillStyle = `rgba(145, 58, 96, ${alpha * 0.65})`;
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.08, y + ry * 0.18, rx * 1.06, ry * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(92, 34, 62, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.84, ry * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a filled & stroked closed polygon from an array of `{ x, y }` points.
 */
export function drawPoly(ctx, pts, fillStyle, strokeStyle = null, lineWidth = 1.2) {
  if (!pts || pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/**
 * Draw a true 3D Isometric Prism box at ANY camera orbit yaw (`yaw` radians).
 * Automatically culls back faces, assigns dynamic directional lighting based on face
 * orientation toward the top-left studio key light, and returns the exact 2D convex hull `hitPoly`.
 */
export function drawIsoBox3D(ctx, proj, yaw, { x, y, z, dx, dy, dz }, colors, opts = {}) {
  const p000 = proj(x, y, z);
  const p100 = proj(x + dx, y, z);
  const p110 = proj(x + dx, y + dy, z);
  const p010 = proj(x, y + dy, z);

  const p001 = proj(x, y, z + dz);
  const p101 = proj(x + dx, y, z + dz);
  const p111 = proj(x + dx, y + dy, z + dz);
  const p011 = proj(x, y + dy, z + dz);

  const stroke = colors.stroke || null;
  const lw = opts.lineWidth ?? 1.2;

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  // Camera depth vector in world XY is (sinY, cosY); camera right vector is (cosY, -sinY)
  // Faces whose outward normal has positive dot with depth vector face the camera!
  const sideCandidates = [
    { vis: sinY > 1e-4, screenRightDot: cosY, pts: [p101, p111, p110, p100] },   // +x face
    { vis: sinY < -1e-4, screenRightDot: -cosY, pts: [p001, p011, p010, p000] }, // -x face
    { vis: cosY > 1e-4, screenRightDot: -sinY, pts: [p011, p111, p110, p010] },  // +y face
    { vis: cosY < -1e-4, screenRightDot: sinY, pts: [p001, p101, p100, p000] },  // -y face
  ];

  // Key light comes from screen-left: faces pointing more left (screenRightDot < 0) get lighter `colors.left`
  for (const face of sideCandidates) {
    if (!face.vis) continue;
    const fill = face.screenRightDot <= 0 ? colors.left : colors.right;
    drawPoly(ctx, face.pts, fill, stroke, lw);
  }

  // Top face (z + dz plane — always visible from elevated 2.5D tabletop camera)
  const topFace = [p001, p101, p111, p011];
  if (colors.topLight && colors.topDark) {
    const grad = ctx.createLinearGradient(p001.x, p001.y, p111.x, p111.y);
    grad.addColorStop(0, colors.topLight);
    grad.addColorStop(1, colors.topDark);
    drawPoly(ctx, topFace, grad, stroke, lw);
  } else {
    drawPoly(ctx, topFace, colors.top, stroke, lw);
  }

  // Subtle wood-grain accent on top face
  if (opts.grainAxis === 'x') {
    const mid1 = proj(x + dx * 0.08, y + dy * 0.5, z + dz);
    const mid2 = proj(x + dx * 0.92, y + dy * 0.5, z + dz);
    ctx.beginPath();
    ctx.moveTo(mid1.x, mid1.y);
    ctx.lineTo(mid2.x, mid2.y);
    ctx.strokeStyle = 'rgba(120, 68, 22, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (opts.grainAxis === 'y') {
    const mid1 = proj(x + dx * 0.5, y + dy * 0.08, z + dz);
    const mid2 = proj(x + dx * 0.5, y + dy * 0.92, z + dz);
    ctx.beginPath();
    ctx.moveTo(mid1.x, mid1.y);
    ctx.lineTo(mid2.x, mid2.y);
    ctx.strokeStyle = 'rgba(120, 68, 22, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Specular top rim highlight
  if (opts.specular !== false) {
    ctx.beginPath();
    ctx.moveTo(p001.x, p001.y);
    ctx.lineTo(p101.x, p101.y);
    ctx.strokeStyle = opts.specularColor || 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  const allCorners = [p000, p100, p110, p010, p001, p101, p111, p011];
  return {
    hitPoly: convexHull2D(allCorners),
    topFace,
    center: proj(x + dx / 2, y + dy / 2, z + dz / 2),
    topCenter: proj(x + dx / 2, y + dy / 2, z + dz),
  };
}

/**
 * Convenience alias for fixed 45-degree isometric prism rendering (backward compatible).
 */
export function drawIsoBox(ctx, proj, box, colors, opts = {}) {
  return drawIsoBox3D(ctx, proj, Math.PI / 4, box, colors, opts);
}

/**
 * Draw an Oblique 3/4 Extruded Box (used for ICECOOL 3D walls & Crocodile 3D teeth).
 */
export function drawObliqueBox(ctx, x, y, w, h, height, colors, { radius = 3, shadow = true, shadowDx = 8, shadowDy = 7 } = {}) {
  if (shadow && height > 1) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.roundRect(x + shadowDx, y + shadowDy, w, h, radius);
    ctx.fill();
  }

  const frontGrad = ctx.createLinearGradient(x, y + h - height, x, y + h);
  frontGrad.addColorStop(0, colors.frontTop || colors.front);
  frontGrad.addColorStop(1, colors.frontBottom || colors.front);
  ctx.fillStyle = frontGrad;
  ctx.beginPath();
  ctx.roundRect(x, y - height + h * 0.25, w, height + h * 0.75, radius);
  ctx.fill();
  if (colors.stroke) {
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  if (colors.sideShade && w > 8) {
    ctx.fillStyle = colors.sideShade;
    ctx.beginPath();
    ctx.roundRect(x + w - Math.min(6, w * 0.28), y - height + h * 0.3, Math.min(6, w * 0.28), height + h * 0.68, radius);
    ctx.fill();
  }

  const topGrad = ctx.createLinearGradient(x, y - height, x + w, y - height + h);
  topGrad.addColorStop(0, colors.topLight || colors.top);
  topGrad.addColorStop(1, colors.topDark || colors.top);
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.roundRect(x, y - height, w, h, radius);
  ctx.fill();
  if (colors.stroke) {
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + radius, y - height + 1.5);
  ctx.lineTo(x + w - radius, y - height + 1.5);
  ctx.stroke();
}

/**
 * Draw a glossy 3D shaded toy sphere (apples, beads, penguins, rivets).
 */
export function drawGlossySphere(ctx, x, y, r, { light, mid, dark, stroke = '#FFFFFF', lineWidth = 1.8 }) {
  const grad = ctx.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.08, x, y, r * 1.05);
  grad.addColorStop(0, light);
  grad.addColorStop(0.55, mid);
  grad.addColorStop(1, dark);

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.32, y - r * 0.34, r * 0.28, r * 0.16, -0.55, 0, Math.PI * 2);
  ctx.fill();
}
