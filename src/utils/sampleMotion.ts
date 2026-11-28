/**
 * Renders a deterministic high-contrast 3D-shaded geometric motion frame at `timeSec`
 * onto a 2D canvas so users can immediately test real-time FPS dithering & video export
 * without needing to supply an external MP4/WebM file.
 */
export const SAMPLE_MOTION_DURATION = 8; // seconds loop

export function renderSampleMotionFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number
): void {
  const t = (timeSec % SAMPLE_MOTION_DURATION) / SAMPLE_MOTION_DURATION;
  const angle = t * Math.PI * 2;

  // Deep studio gradient backdrop
  const bg = ctx.createRadialGradient(
    width * (0.5 + 0.16 * Math.cos(angle)),
    height * (0.45 + 0.12 * Math.sin(angle)),
    width * 0.05,
    width * 0.5,
    height * 0.5,
    width * 0.72
  );
  bg.addColorStop(0, '#3a3a42');
  bg.addColorStop(0.5, '#16161a');
  bg.addColorStop(1, '#060608');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const baseRadius = Math.min(width, height) * 0.26;

  // Sweeping light source coordinates
  const lx = cx + Math.cos(angle) * baseRadius * 0.75;
  const ly = cy + Math.sin(angle) * baseRadius * 0.55;

  // Orbiting geometric moons (behind and in front)
  const orbiters = [
    { phase: 0, dist: 1.55, size: 0.24, tilt: 0.35 },
    { phase: Math.PI * 0.66, dist: 1.45, size: 0.18, tilt: -0.45 },
    { phase: Math.PI * 1.33, dist: 1.65, size: 0.15, tilt: 0.2 },
  ];

  // Draw back half of orbiters
  for (const orb of orbiters) {
    const a = angle + orb.phase;
    if (Math.sin(a) < 0) {
      drawShadedOrb(
        ctx,
        cx + Math.cos(a) * baseRadius * orb.dist,
        cy + Math.sin(a) * baseRadius * orb.dist * orb.tilt,
        baseRadius * orb.size,
        lx,
        ly
      );
    }
  }

  // Soft studio floor reflection ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(angle) * 0.18);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.lineWidth = Math.max(2, baseRadius * 0.035);
  ctx.beginPath();
  ctx.ellipse(0, 0, baseRadius * 1.55, baseRadius * 0.44, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = Math.max(1, baseRadius * 0.015);
  ctx.beginPath();
  ctx.ellipse(0, 0, baseRadius * 1.85, baseRadius * 0.54, 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Central sculpted sphere with rich highlight-to-shadow falloff
  drawShadedOrb(ctx, cx, cy, baseRadius, lx, ly);

  // Subtle geometric latitude lines across central sphere for crisp dithering edge test
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  for (let i = -3; i <= 3; i++) {
    const offset = ((i / 4) + ((t * 2) % 0.25)) * baseRadius * 0.9;
    ctx.beginPath();
    ctx.ellipse(cx, cy + offset, baseRadius * 1.05, baseRadius * 0.22, 0.12, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Draw front half of orbiters
  for (const orb of orbiters) {
    const a = angle + orb.phase;
    if (Math.sin(a) >= 0) {
      drawShadedOrb(
        ctx,
        cx + Math.cos(a) * baseRadius * orb.dist,
        cy + Math.sin(a) * baseRadius * orb.dist * orb.tilt,
        baseRadius * orb.size,
        lx,
        ly
      );
    }
  }
}

function drawShadedOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lightX: number,
  lightY: number
): void {
  const dx = lightX - x;
  const dy = lightY - y;
  const dist = Math.hypot(dx, dy) || 1;
  const hx = x + (dx / dist) * r * 0.42;
  const hy = y + (dy / dist) * r * 0.42;

  const grad = ctx.createRadialGradient(hx, hy, r * 0.04, x, y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, '#d4d4d8');
  grad.addColorStop(0.68, '#3f3f46');
  grad.addColorStop(1, '#09090b');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
