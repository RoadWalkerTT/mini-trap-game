/**
 * Shared 2.5D Tabletop Studio Geometry & Toy-Shading Toolkit
 * Matches Mini Trap Game's visual DNA:
 * - Unified top-left studio key light & warm rose tabletop ambient occlusion
 * - True isometric prism extrusion (Top / Left / Right faces + inner bevel + hit polygon)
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
 * Soft grounded tabletop studio shadow (dual-layer ambient occlusion + directional key shadow).
 */
export function drawStudioShadow(ctx, x, y, rx, ry, alpha = 0.18) {
  ctx.save();
  // Offset directional shadow (light from top-left -> shadow toward bottom-right)
  ctx.fillStyle = `rgba(145, 58, 96, ${alpha * 0.65})`;
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.08, y + ry * 0.18, rx * 1.06, ry * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tighter ambient occlusion contact shadow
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
 * Draw a true 3D Isometric Prism box using a caller-supplied projection `proj(x, y, z) -> { x, y }`.
 * Convention:
 * - `+x` goes down-right (front-right face visible at `x + dx`)
 * - `+y` goes down-left  (front-left face visible at `y + dy`)
 * - `+z` goes straight up (top face visible at `z + dz`)
 *
 * Returns the 6-vertex silhouette polygon `hitPoly` for exact 2.5D hit-testing.
 */
export function drawIsoBox(ctx, proj, { x, y, z, dx, dy, dz }, colors, opts = {}) {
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

  // Front-left face (y + dy plane, facing bottom-left)
  const leftFace = [p011, p111, p110, p010];
  drawPoly(ctx, leftFace, colors.left, stroke, lw);

  // Front-right face (x + dx plane, facing bottom-right — deeper shade)
  const rightFace = [p101, p111, p110, p100];
  drawPoly(ctx, rightFace, colors.right, stroke, lw);

  // Top face (z + dz plane — brightest studio key light)
  const topFace = [p001, p101, p111, p011];
  if (colors.topLight && colors.topDark) {
    const grad = ctx.createLinearGradient(p001.x, p001.y, p111.x, p111.y);
    grad.addColorStop(0, colors.topLight);
    grad.addColorStop(1, colors.topDark);
    drawPoly(ctx, topFace, grad, stroke, lw);
  } else {
    drawPoly(ctx, topFace, colors.top, stroke, lw);
  }

  // Crisp toy-specular highlight along the back-left / top ridge
  if (opts.specular !== false) {
    ctx.beginPath();
    ctx.moveTo(p011.x, p011.y);
    ctx.lineTo(p001.x, p001.y);
    ctx.lineTo(p101.x, p101.y);
    ctx.strokeStyle = opts.specularColor || 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Optional wood-grain accent lines on visible faces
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

  // Outer silhouette hex polygon for exact hit-testing (top-back -> right -> front-bottom -> left)
  const hitPoly = [p001, p101, p100, p110, p010, p011];
  return {
    hitPoly,
    topFace,
    leftFace,
    rightFace,
    center: proj(x + dx / 2, y + dy / 2, z + dz / 2),
    topCenter: proj(x + dx / 2, y + dy / 2, z + dz),
  };
}

/**
 * Draw an Oblique 3/4 Extruded Box (used for ICECOOL 3D walls & Crocodile 3D teeth).
 * `x, y, w, h` are on the screen-projected floor plane; `height` extrudes straight up (`-y`),
 * with optional slight `sideSkew` for 3/4 depth perspective.
 */
export function drawObliqueBox(ctx, x, y, w, h, height, colors, { radius = 3, shadow = true, shadowDx = 8, shadowDy = 7 } = {}) {
  if (shadow && height > 1) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.roundRect(x + shadowDx, y + shadowDy, w, h, radius);
    ctx.fill();
  }

  // Front extruded vertical face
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

  // Subtle right-side shading strip for 3D key-light cue
  if (colors.sideShade && w > 8) {
    ctx.fillStyle = colors.sideShade;
    ctx.beginPath();
    ctx.roundRect(x + w - Math.min(6, w * 0.28), y - height + h * 0.3, Math.min(6, w * 0.28), height + h * 0.68, radius);
    ctx.fill();
  }

  // Bright top face elevated by `height`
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

  // Glossy specular top-left rim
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

  // Crisp studio specular crescent
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.32, y - r * 0.34, r * 0.28, r * 0.16, -0.55, 0, Math.PI * 2);
  ctx.fill();
}
