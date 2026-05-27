/// <reference lib="webworker" />

import { CarState, SimulationFrame } from '../../../core/models/car-state.model';
import { CityMapData } from '../../../core/models/city-map.model';

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let staticLayer: ImageBitmap | null = null;
let mapData: CityMapData | null = null;
let carMap = new Map<string, CarState>();
let animationPending = false;
let worldToCanvas = 1;
let offsetX = 0;
let offsetY = 0;
let viewScale = 1;
let viewPanX = 0;
let viewPanY = 0;

// ─── Message handling ──────────────────────────────────────────────────────

addEventListener('message', ({ data }) => {
  switch (data.type) {
    case 'init':
      canvas = data.canvas as OffscreenCanvas;
      ctx = canvas.getContext('2d')!;
      break;

    case 'map':
      mapData = data.map as CityMapData;
      buildStaticLayer();
      break;

    case 'frame':
      applyFrame(data.frame as SimulationFrame);
      scheduleRender();
      break;

    case 'resize':
      if (canvas) {
        canvas.width = data.width;
        canvas.height = data.height;
        buildStaticLayer();
        scheduleRender();
      }
      break;

    case 'clear':
      carMap.clear();
      scheduleRender();
      break;

    case 'pan':
      viewPanX = data.panX;
      viewPanY = data.panY;
      viewScale = data.scale;
      buildStaticLayer();
      scheduleRender();
      break;
  }
});

function applyFrame(frame: SimulationFrame): void {
  for (const delta of frame.deltas) {
    if (delta.status === 'ARRIVED') {
      carMap.delete(delta.carId);
    } else {
      carMap.set(delta.carId, {
        carId: delta.carId,
        x: delta.x,
        y: delta.y,
        heading: delta.heading,
        status: delta.status,
        color: delta.color
      });
    }
  }
  for (const id of frame.removedCarIds) {
    carMap.delete(id);
  }
}

function scheduleRender(): void {
  if (!animationPending) {
    animationPending = true;
    // OffscreenCanvas doesn't have requestAnimationFrame; use setTimeout(0)
    setTimeout(render, 0);
  }
}

function buildStaticLayer(): void {
  if (!canvas || !ctx || !mapData) return;

  const w = canvas.width;
  const h = canvas.height;

  computeTransform(w, h);

  const offscreen = new OffscreenCanvas(w, h);
  const sCtx = offscreen.getContext('2d')!;

  // Background
  sCtx.fillStyle = '#1a1a2e';
  sCtx.fillRect(0, 0, w, h);

  // Draw zones as subtle rectangles
  for (const zone of mapData.zones) {
    const x1 = worldX(zone.x);
    const y1 = worldY(zone.y);
    const x2 = worldX(zone.x + zone.w);
    const y2 = worldY(zone.y + zone.h);
    sCtx.strokeStyle = 'rgba(100, 120, 200, 0.1)';
    sCtx.lineWidth = 0.5;
    sCtx.strokeRect(x1, y1, x2 - x1, y2 - y1);
  }

  // Draw streets
  sCtx.strokeStyle = '#2d3561';
  sCtx.lineWidth = 1;
  sCtx.beginPath();
  for (const seg of mapData.streets) {
    sCtx.moveTo(worldX(seg[0]), worldY(seg[1]));
    sCtx.lineTo(worldX(seg[2]), worldY(seg[3]));
  }
  sCtx.stroke();

  // Draw highways (wider, brighter)
  sCtx.strokeStyle = '#4a5080';
  sCtx.lineWidth = 2.5;
  sCtx.beginPath();
  for (const seg of mapData.highways) {
    sCtx.moveTo(worldX(seg[0]), worldY(seg[1]));
    sCtx.lineTo(worldX(seg[2]), worldY(seg[3]));
  }
  sCtx.stroke();

  staticLayer = offscreen.transferToImageBitmap();
}

function render(): void {
  animationPending = false;
  if (!canvas || !ctx || !mapData) return;

  const w = canvas.width;
  const h = canvas.height;

  // Layer 1: static map
  ctx.clearRect(0, 0, w, h);
  if (staticLayer) {
    ctx.drawImage(staticLayer, 0, 0);
  } else {
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, w, h);
  }

  // Layer 2: cars
  const carSize = Math.max(3, worldToCanvas * 2.5);
  for (const car of carMap.values()) {
    drawCar(ctx, car, carSize);
  }
}

function drawCar(c: OffscreenCanvasRenderingContext2D, car: CarState, size: number): void {
  const cx = worldX(car.x);
  const cy = worldY(car.y);

  c.save();
  c.translate(cx, cy);
  c.rotate(car.heading);

  // Car body
  c.fillStyle = car.color;
  c.globalAlpha = car.status === 'WAITING_LIGHT' ? 0.6 :
                  car.status === 'WAITING_TRAFFIC' ? 0.7 : 1.0;
  c.fillRect(-size, -size * 0.5, size * 2, size);

  // Headlight indicator (tiny white dot at front)
  c.fillStyle = '#ffffff';
  c.globalAlpha = 0.9;
  c.fillRect(size * 0.7, -size * 0.15, size * 0.3, size * 0.3);

  c.globalAlpha = 1.0;
  c.restore();
}

// ─── Coordinate transforms ─────────────────────────────────────────────────

function computeTransform(w: number, h: number): void {
  if (!mapData) return;
  const scaleX = w / mapData.width;
  const scaleY = h / mapData.height;
  worldToCanvas = Math.min(scaleX, scaleY) * viewScale;
  offsetX = (w - mapData.width * worldToCanvas) / 2 + viewPanX;
  offsetY = (h - mapData.height * worldToCanvas) / 2 + viewPanY;
}

function worldX(wx: number): number {
  return wx * worldToCanvas + offsetX;
}

function worldY(wy: number): number {
  return wy * worldToCanvas + offsetY;
}
