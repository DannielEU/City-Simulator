import {
  Component, OnInit, OnDestroy, ElementRef, ViewChild,
  AfterViewInit, HostListener, Input, OnChanges, SimpleChanges
} from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { CityMapData } from '../../../core/models/city-map.model';
import { SimulationFrame } from '../../../core/models/car-state.model';
import { WebSocketService } from '../../../core/services/websocket.service';
import { SimulationService } from '../../../core/services/simulation.service';

@Component({
  selector: 'app-city-canvas',
  standalone: true,
  template: `
    <canvas #cityCanvas
      style="display:block;width:100%;height:100%;cursor:grab"
      (mousedown)="onMouseDown($event)"
      (mousemove)="onMouseMove($event)"
      (mouseup)="onMouseUp()"
      (mouseleave)="onMouseUp()"
      (wheel)="onWheel($event)">
    </canvas>
  `
})
export class CityCanvasComponent implements AfterViewInit, OnDestroy, OnChanges {
  @ViewChild('cityCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  @Input() mapData: CityMapData | null = null;

  private worker!: Worker;
  private destroy$ = new Subject<void>();
  private offscreen?: OffscreenCanvas;

  // Pan & zoom state
  private scale = 1;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  constructor(
    private wsService: WebSocketService,
    private simService: SimulationService
  ) {}

  ngAfterViewInit(): void {
    this.initWorker();
    this.subscribeToFrames();
    this.handleResize();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mapData'] && this.mapData && this.worker) {
      this.worker.postMessage({ type: 'map', map: this.mapData });
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.worker?.terminate();
  }

  @HostListener('window:resize')
  handleResize(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * devicePixelRatio;
    canvas.height = rect.height * devicePixelRatio;
    this.worker?.postMessage({ type: 'resize', width: canvas.width, height: canvas.height });
  }

  onMouseDown(e: MouseEvent): void {
    this.dragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  }

  onMouseMove(e: MouseEvent): void {
    if (!this.dragging) return;
    this.panX += (e.clientX - this.lastMouseX) * devicePixelRatio;
    this.panY += (e.clientY - this.lastMouseY) * devicePixelRatio;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.sendPan();
  }

  onMouseUp(): void {
    this.dragging = false;
  }

  onWheel(e: WheelEvent): void {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    this.scale = Math.max(0.3, Math.min(this.scale * delta, 20));
    this.sendPan();
  }

  resetView(): void {
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.sendPan();
  }

  private initWorker(): void {
    const canvas = this.canvasRef.nativeElement;
    this.offscreen = canvas.transferControlToOffscreen();
    this.worker = new Worker(new URL('./simulation.worker', import.meta.url), { type: 'module' });
    this.worker.postMessage({ type: 'init', canvas: this.offscreen }, [this.offscreen]);

    if (this.mapData) {
      this.worker.postMessage({ type: 'map', map: this.mapData });
    }
  }

  private subscribeToFrames(): void {
    this.wsService.frames$().pipe(
      takeUntil(this.destroy$)
    ).subscribe((frame: SimulationFrame) => {
      this.simService.applyFrame(frame);
      this.worker?.postMessage({ type: 'frame', frame });
    });

    this.simService.clear$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.worker?.postMessage({ type: 'clear' });
    });
  }

  private sendPan(): void {
    this.worker?.postMessage({
      type: 'pan',
      panX: this.panX,
      panY: this.panY,
      scale: this.scale
    });
  }
}
