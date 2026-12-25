import * as THREE from 'three';

/**
 * Generates a high-contrast dark forest-green architectural window facade
 * texture with subtle emerald, mint, and warm interior lights.
 */
export function createFacadeTexture(
  maxAnisotropy: number,
  accent: 'emerald' | 'lime' | 'mint' = 'emerald',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base dark architectural glass cladding
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#0E2D23');
  grad.addColorStop(0.55, '#092019');
  grad.addColorStop(1, '#061611');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal slab bands
  const cols = 8;
  const rows = 22;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;

  let seed = accent === 'emerald' ? 11 : accent === 'lime' ? 29 : 53;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 1; r < rows - 1; r++) {
    // Architectural mullion line
    ctx.fillStyle = 'rgba(0, 199, 129, 0.08)';
    ctx.fillRect(0, r * cellH, canvas.width, 1.5);

    for (let c = 0; c < cols; c++) {
      const lit = rand();
      if (lit > 0.78) {
        ctx.fillStyle =
          accent === 'lime' && lit > 0.92
            ? 'rgba(183, 255, 74, 0.72)'
            : lit > 0.9
              ? 'rgba(117, 230, 177, 0.70)'
              : 'rgba(0, 199, 129, 0.48)';
      } else if (lit > 0.62) {
        ctx.fillStyle = 'rgba(20, 74, 56, 0.55)';
      } else {
        ctx.fillStyle = 'rgba(5, 19, 14, 0.85)';
      }

      ctx.fillRect(
        c * cellW + 4,
        r * cellH + 5,
        cellW - 8,
        cellH - 9,
      );
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a topographic contour & architectural grid surface texture for the
 * Emerald Future City basin ground plane.
 */
export function createTerrainGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#071E17';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle ambient tonal variation
  const radial = ctx.createRadialGradient(512, 512, 60, 512, 512, 560);
  radial.addColorStop(0, 'rgba(0, 199, 129, 0.08)');
  radial.addColorStop(0.55, 'rgba(10, 40, 30, 0.04)');
  radial.addColorStop(1, 'rgba(4, 18, 13, 0.25)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 1024, 1024);

  // Primary fine spatial grid
  ctx.strokeStyle = 'rgba(0, 199, 129, 0.14)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = 0; i <= 1024; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // Secondary major sector lines
  ctx.strokeStyle = 'rgba(117, 230, 177, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += step * 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // Subtle organic topographic ring contours
  ctx.strokeStyle = 'rgba(183, 255, 74, 0.12)';
  ctx.lineWidth = 1.5;
  for (let r = 90; r < 540; r += 85) {
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.12) {
      const wobble = 1 + Math.sin(a * 3 + r * 0.02) * 0.08 + Math.cos(a * 5) * 0.04;
      const px = 460 + Math.cos(a) * r * wobble;
      const py = 500 + Math.sin(a) * r * wobble * 0.86;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft radial glow / contact shadow disc texture.
 */
export function createRadialGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.5, innerRgba.replace(/[\d.]+\)$/, '0.32)'));
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
