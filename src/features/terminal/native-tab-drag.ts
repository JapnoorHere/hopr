import type { DragPointer } from "$lib/ipc";
import { commands } from "$lib/ipc";

export class NativeTabDrag {
  #queued: DragPointer | null = null;
  #inFlight: Promise<void> | null = null;

  constructor(
    private readonly start: { x: number; y: number },
    private readonly title: string,
    readonly floating: boolean,
  ) {}

  #pointer(event: PointerEvent, tracking: boolean): DragPointer {
    return {
      x: event.clientX,
      y: event.clientY,
      startX: this.start.x,
      startY: this.start.y,
      floating: this.floating,
      tracking,
      title: this.title,
    };
  }

  update(event: PointerEvent, tracking: boolean) {
    this.#queued = this.#pointer(event, tracking);
    this.#inFlight ??= this.#drain();
  }

  async #drain() {
    while (this.#queued) {
      const pointer = this.#queued;
      this.#queued = null;
      await commands.windowDragTrack(pointer).catch(() => undefined);
    }
    this.#inFlight = null;
  }

  async finish(event: PointerEvent, tracking: boolean) {
    this.#queued = null;
    await this.#inFlight;
    try {
      if (!tracking) return null;
      const target = await commands.windowDragTrack(this.#pointer(event, true));
      return target.status === "ok" ? target.data : null;
    } finally {
      // Dropped back inside this window: put away the window that followed the pointer.
      await commands.windowDragEnd(!tracking);
    }
  }

  async cancel() {
    this.#queued = null;
    await this.#inFlight;
    await commands.windowDragEnd(true);
  }
}
